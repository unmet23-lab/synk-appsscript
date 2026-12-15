//! A protected DACL is installed before linking. Only explicit ACEs are
//! supplied for reinheritance, with the destination pinned by its file ID.
use super::*;
use windows_sys::Win32::{
    Foundation::{LocalFree, HANDLE},
    Security::{Authorization::*, *},
    System::Threading::{GetCurrentProcess, OpenProcessToken},
};

fn status(code: u32) -> io::Result<()> {
    if code == 0 {
        Ok(())
    } else {
        Err(io::Error::from_raw_os_error(code as i32))
    }
}

struct Descriptor(PSECURITY_DESCRIPTOR);
impl Drop for Descriptor {
    fn drop(&mut self) {
        unsafe {
            LocalFree(self.0);
        }
    }
}

pub struct Acl {
    _descriptor: Descriptor,
    acl: *mut ACL,
    pub protected: bool,
}

impl Acl {
    fn get(handle: Option<HANDLE>, path: Option<&Path>) -> io::Result<Self> {
        let mut sd = null_mut();
        let mut acl = null_mut();
        let mut control = 0;
        let mut rev = 0;
        // Get[Named]SecurityInfo returns an ACL borrowed from the allocated
        // descriptor. Keep that allocation until all ACE reads end.
        unsafe {
            status(if let Some(h) = handle {
                GetSecurityInfo(
                    h,
                    SE_FILE_OBJECT,
                    DACL_SECURITY_INFORMATION,
                    null_mut(),
                    null_mut(),
                    &mut acl,
                    null_mut(),
                    &mut sd,
                )
            } else {
                GetNamedSecurityInfoW(
                    wide(path.unwrap()).as_ptr(),
                    SE_FILE_OBJECT,
                    DACL_SECURITY_INFORMATION,
                    null_mut(),
                    null_mut(),
                    &mut acl,
                    null_mut(),
                    &mut sd,
                )
            })?;
            let owner = Descriptor(sd);
            if acl.is_null() {
                return Err(io::Error::other("dacl_missing"));
            }
            check(GetSecurityDescriptorControl(sd, &mut control, &mut rev))?;
            Ok(Self {
                _descriptor: owner,
                acl,
                protected: control & SE_DACL_PROTECTED != 0,
            })
        }
    }

    pub fn handle(f: &File) -> io::Result<Self> {
        Self::get(Some(f.as_raw_handle()), None)
    }

    pub(super) fn aces(&self, ignore_inherited: bool) -> io::Result<Vec<Vec<u8>>> {
        let mut aces = Vec::new();
        unsafe {
            for index in 0..(*self.acl).AceCount {
                let mut p = null_mut();
                check(GetAce(self.acl, u32::from(index), &mut p))?;
                let size = (*p.cast::<ACE_HEADER>()).AceSize as usize;
                let mut bytes = std::slice::from_raw_parts(p.cast::<u8>(), size).to_vec();
                if ignore_inherited {
                    bytes[1] &= !(INHERITED_ACE as u8);
                }
                aces.push(bytes);
            }
        }
        Ok(aces)
    }

    fn selected(&self, inherited: bool) -> io::Result<Vec<Vec<u8>>> {
        Ok(self
            .aces(false)?
            .into_iter()
            .filter(|v| (v[1] & INHERITED_ACE as u8 != 0) == inherited)
            .collect())
    }

    pub fn preapply(&self, m: &Entry, permissions: Option<fs::Permissions>) -> io::Result<()> {
        let path = m.staged_new_path.as_ref().unwrap();
        let (file, meta) = open(
            path,
            READ_CONTROL | WRITE_DAC | FILE_WRITE_ATTRIBUTES,
            FILE_SHARE_READ,
            false,
        )?;
        if Some(identity(&meta)) != m.staged_new_file_id {
            return Err(io::Error::other("staging_changed"));
        }
        if let Some(p) = permissions {
            file.set_permissions(p)?;
        }
        unsafe {
            status(SetSecurityInfo(
                file.as_raw_handle(),
                SE_FILE_OBJECT,
                DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION,
                null_mut(),
                null_mut(),
                self.acl,
                null(),
            ))?;
        }
        let check = Self::handle(&file)?;
        let mut expected = self.aces(true)?;
        let actual = check.aces(true)?;
        if !self.protected && expected != actual {
            // NTFS may collapse consecutive identical allow ACEs when
            // protection clears their inheritance flag. finish checks both
            // original explicit ACEs and destination inheritance exactly.
            expected.dedup_by(|a, b| a[0] == 0 && a == b);
        }
        if !check.protected || expected != actual {
            return Err(io::Error::other("dacl_mismatch"));
        }
        Ok(())
    }

    // Cache the probe descriptor for CREATE and its inherited ACEs for both
    // operations. A moved file may still carry its previous parent's ACEs.
    pub fn prepare_cached(m: &Entry, parents: &mut commit::Parents) -> io::Result<()> {
        let parent = m.target.parent().unwrap();
        if let Some((acl, _)) = parents.get(parent) {
            return acl.preapply(m, None);
        }
        let acl = prepare_create(m)?;
        let expected = acl.selected(true)?;
        parents.insert(parent.to_owned(), (acl, expected));
        Ok(())
    }

    pub fn finish(
        m: &Entry,
        original: Option<&Self>,
        parents: &mut commit::Parents,
    ) -> io::Result<()> {
        let protected = original.is_some_and(|a| a.protected);
        let access = if protected {
            GENERIC_READ
        } else {
            GENERIC_READ | WRITE_DAC
        };
        let (pin, meta) = open(&m.target, access, FILE_SHARE_READ, false)?;
        if Some(identity(&meta)) != m.staged_new_file_id {
            return Err(io::Error::other("dacl_file_id_mismatch"));
        }
        if protected {
            return Ok(());
        }
        let parent = m.target.parent().unwrap();
        if !parents.contains_key(parent) {
            let probe = inherited_acl(m)?;
            let expected = probe.selected(true)?;
            parents.insert(parent.to_owned(), (probe, expected));
        }
        let (probe, inherited) = &parents[parent];
        let source = original.unwrap_or(probe);
        let aces = if original.is_none() {
            Vec::new()
        } else {
            source.selected(false)?
        };
        let size = unsafe { usize::from((*source.acl).AclSize) };
        let mut explicit = vec![0u32; size.div_ceil(4)];
        let acl = explicit.as_mut_ptr().cast::<ACL>();
        unsafe {
            check(InitializeAcl(acl, size as u32, ACL_REVISION_DS))?;
            for ace in &aces {
                check(AddAce(
                    acl,
                    ACL_REVISION_DS,
                    u32::MAX,
                    ace.as_ptr().cast(),
                    ace.len() as u32,
                ))?;
            }
            status(SetSecurityInfo(
                pin.as_raw_handle(),
                SE_FILE_OBJECT,
                DACL_SECURITY_INFORMATION | UNPROTECTED_DACL_SECURITY_INFORMATION,
                null_mut(),
                null_mut(),
                acl,
                null(),
            ))?;
        }
        let after = Self::handle(&pin)?;
        if after.protected || after.selected(false)? != aces || &after.selected(true)? != inherited
        {
            return Err(io::Error::other("dacl_inherit_mismatch"));
        }
        Ok(())
    }
}

pub fn protect(dir: &Path) -> io::Result<()> {
    let mut raw = null_mut();
    // Use the current token SID, not the directory owner (which can be a
    // group). Both the directory and its children are private during staging.
    unsafe {
        check(OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut raw))?;
        let token = OwnedHandle::from_raw_handle(raw);
        let mut user = [0usize; 128];
        let mut len = 0;
        check(GetTokenInformation(
            token.as_raw_handle(),
            TokenUser,
            user.as_mut_ptr().cast(),
            size_of_val(&user) as u32,
            &mut len,
        ))?;
        let sid = (*user.as_ptr().cast::<TOKEN_USER>()).User.Sid;
        let mut data = [0u32; 128];
        let acl = data.as_mut_ptr().cast::<ACL>();
        check(InitializeAcl(acl, size_of_val(&data) as u32, ACL_REVISION))?;
        check(AddAccessAllowedAceEx(
            acl,
            ACL_REVISION,
            OBJECT_INHERIT_ACE | CONTAINER_INHERIT_ACE,
            FILE_ALL_ACCESS,
            sid,
        ))?;
        status(SetNamedSecurityInfoW(
            wide(dir).as_ptr(),
            SE_FILE_OBJECT,
            DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION,
            null_mut(),
            null_mut(),
            acl,
            null(),
        ))?;
        let after = Acl::get(None, Some(dir))?;
        if !after.protected || (*after.acl).AceCount != 1 {
            return Err(io::Error::other("wal_dir_dacl_failed"));
        }
        let mut ace = null_mut();
        check(GetAce(after.acl, 0, &mut ace))?;
        let allow = ace.cast::<ACCESS_ALLOWED_ACE>();
        if (*allow).Header.AceType != 0
            || EqualSid(sid, std::ptr::addr_of_mut!((*allow).SidStart).cast()) == 0
        {
            return Err(io::Error::other("wal_dir_dacl_failed"));
        }
    }
    Ok(())
}

#[cfg(test)]
#[test]
fn modify_moved_files_inherits_from_current_parent_only() {
    let repo = tempfile::tempdir().unwrap();
    let root = repo.path();
    let a = root.join("a");
    let b = root.join("b");
    fs::create_dir(&a).unwrap();
    fs::create_dir(&b).unwrap();
    protect(&a).unwrap();
    let peer = b.join("peer");
    fs::write(&peer, "after").unwrap();
    let expected = Acl::get(None, Some(&peer)).unwrap().selected(true).unwrap();
    for flag in ["none", "explicit", "duplicate"] {
        let src = a.join("note");
        let name = format!("note-{flag}");
        let target = b.join(&name);
        fs::write(&src, "before").unwrap();
        if flag != "none" {
            unsafe {
                let mut sid = [0u32; 32];
                let mut len = size_of_val(&sid) as u32;
                check(CreateWellKnownSid(
                    WinWorldSid,
                    null_mut(),
                    sid.as_mut_ptr().cast(),
                    &mut len,
                ))
                .unwrap();
                let mut buf = [0u32; 64];
                let acl = buf.as_mut_ptr().cast::<ACL>();
                check(InitializeAcl(acl, size_of_val(&buf) as u32, ACL_REVISION)).unwrap();
                if flag == "duplicate" {
                    let ace = Acl::get(None, Some(&src))
                        .unwrap()
                        .aces(true)
                        .unwrap()
                        .remove(0);
                    check(AddAce(
                        acl,
                        ACL_REVISION,
                        u32::MAX,
                        ace.as_ptr().cast(),
                        ace.len() as u32,
                    ))
                    .unwrap();
                } else {
                    check(AddAccessAllowedAceEx(
                        acl,
                        ACL_REVISION,
                        0,
                        FILE_READ_ATTRIBUTES,
                        sid.as_mut_ptr().cast(),
                    ))
                    .unwrap();
                }
                status(SetNamedSecurityInfoW(
                    wide(&src).as_ptr(),
                    SE_FILE_OBJECT,
                    DACL_SECURITY_INFORMATION | UNPROTECTED_DACL_SECURITY_INFORMATION,
                    null_mut(),
                    null_mut(),
                    acl,
                    null(),
                ))
                .unwrap();
            }
        }
        fs::rename(&src, &target).unwrap();
        let old = Acl::get(None, Some(&target)).unwrap();
        assert!(!old.protected);
        let explicit = old.selected(false).unwrap();
        assert_eq!(!explicit.is_empty(), flag != "none");
        assert_ne!(old.selected(true).unwrap(), expected);
        let report = commit::commit(
            root,
            &wal_dir(root, &name),
            &name,
            &json!({"entries":[{
                "op":"MODIFY","rel":format!("b/{name}"), "sourcePath":peer,
                "sourceHash":hash(&peer).unwrap(), "baseStartHash":hash(&target).unwrap()
            }]}),
        )
        .unwrap();
        assert_eq!(report["code"], 0, "{report}");
        let after = Acl::get(None, Some(&target)).unwrap();
        assert!(!after.protected);
        assert_eq!(after.selected(false).unwrap(), explicit);
        assert_eq!(after.selected(true).unwrap(), expected);
    }
}
