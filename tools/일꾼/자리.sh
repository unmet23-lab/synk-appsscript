# 시험.sh와 준비.sh가 자리 잠금을 쥔 동안 부른다. 자리 밖의 worktree는 정리하지 않는다.
# .git 파일은 하드링크로 복제될 수 있어 파일 자체 대신 등록된 폴더와 파일명을 대조한다.
등록경로같나() (
  cd "$1" && [ "${2##*/}" = .git ] && [ "$(dirname -- "$2")" -ef "$3" ]
)

자리등록확인() {
  local repo=$1 d=$2 forward admin resolved backlink common
  IFS= read -r forward < "$d/.git" || return 1
  case "$forward" in 'gitdir: '*/worktrees/*) ;; *) return 1 ;; esac
  admin="$repo/.git/worktrees/${forward##*/}"
  IFS= read -r backlink < "$admin/gitdir" || return 1
  resolved=$(git -C "$d" rev-parse --absolute-git-dir 2>/dev/null) || resolved=
  [ -z "$resolved" ] || [ "$resolved" -ef "$admin" ] || return 1
  if ! 등록경로같나 "$admin" "$backlink" "$d"; then
    # 이전 경로가 여전히 있으면 복사해 온 .git이다. 살아 있는 다른 자리의 등록을 빼앗지 않는다.
    (cd "$admin" && [ ! -e "$backlink" ] && [ ! -L "$backlink" ]) || return 1
    resolved=
  fi
  if [ -z "$resolved" ]; then
    git -C "$repo" worktree repair "$d" || return 1
    IFS= read -r backlink < "$admin/gitdir" && 등록경로같나 "$admin" "$backlink" "$d" || return 1
  fi
  common=$(git -C "$d" rev-parse --path-format=absolute --git-common-dir) && [ "$common" -ef "$repo/.git" ]
}

자리맞추기() {
  local repo=$1 d=$2 rev=$3 file=tools/lib/일꾼자리희소.txt entry pattern current
  entry=$(git -C "$repo" ls-tree "$rev" -- "$file") || return 1
  if [ -n "$entry" ]; then
    pattern=$(git -C "$repo" show "$rev:$file") || return 1
  else
    # 규칙 도입 이전 커밋에는 PC 실행기가 같은 원본에서 보낸 무늬를 쓴다.
    pattern=$(printf '%s' "${LEGACY_SPARSE_B64:-}" | base64 -d) || return 1
  fi
  [ -n "$pattern" ] && [ ! -L "$d" ] || return 1
  if [ ! -e "$d/.git" ]; then
    # --force는 이 경로의 옛 등록만 대체한다. --no-checkout으로 큰 파일이 먼저 풀리지 않게 한다.
    git -C "$repo" worktree add -q --force --detach --no-checkout "$d" "$rev" || return 1
  fi
  [ -f "$d/.git" ] && 자리등록확인 "$repo" "$d" || return 1
  current=$(git -C "$d" rev-parse --path-format=absolute --git-path info/sparse-checkout) || return 1
  if ! cmp -s "$current" <(printf '%s\n' "$pattern") ||
     [ "$(git -C "$d" config --bool core.sparseCheckout)" != true ] ||
     [ "$(git -C "$d" config --bool core.sparseCheckoutCone)" != false ]; then
    printf '%s\n' "$pattern" | git -C "$d" sparse-checkout set --no-cone --stdin || return 1
  fi
  git -C "$d" checkout -q -f --detach "$rev"
}
