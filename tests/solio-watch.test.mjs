import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {units,watchProgram} from '../tools/solio-watch.mjs';
test('service only runs the isolated status check and is rearmed on boot or a failed run',()=>{
  const u=units(),s=u['solio-watch.service'],t=u['solio-watch.timer'];
  assert.match(s,/Restart=on-failure/);assert.match(s,/ProtectSystem=strict/);
  assert.match(t,/Persistent=true/);assert.match(t,/OnCalendar=.*00\/5/);
});
test('offline, incomplete responses and recovery. Customer identifiers never enter the status',()=>{
 const code=watchProgram()+`
def good():
    test=dict.fromkeys(KEYS,0)
    return dict(freeMB=4000,LIVE=dict(test,secret='ignore-this'),TEST=dict(test,delayed=1))
def fail():raise ValueError()
p=lambda _:None
first=sample(good,{},100,p)
assert first['ok'] and not first['issues'] and 'ignore-this' not in json.dumps(first)
for invalid in [fail,lambda:None,lambda:dict(good(),LIVE={}),lambda:dict(good(),freeMB=True)]:
    broken=sample(invalid,first,200,p)
    assert not broken['ok'] and broken['attempts']==2 and broken['lastGood']==100 and broken['totals']==None
restored=sample(good,broken,300,p)
assert restored['recovered'] and restored['lastGood']==300
for i in range(100):
    sequence=iter([fail,good])
    assert sample(lambda:next(sequence)(),{},300,p)['recovered']
a=good()
a['freeMB']=2047
a['LIVE'].update(review=2,delayed=1)
flagged=sample(lambda:a,first,1900,p)
assert set(flagged['issues'])=={'disk','gap','review','delayed'}
print('verified')
`;
 const res=spawnSync(process.platform==='win32'?'python':'python3',['-I','-B','-c','import sys;exec(sys.stdin.buffer.read(),{"__name__":"test"})'],{input:code,encoding:'utf8',timeout:20000});
 assert.equal(res.status,0,res.stderr);assert.equal(res.stdout.trim(),'verified');
});

test('on-disk report stays atomic across failure, recovery and overlapping checks',()=>{
 const code=watchProgram()+`
import contextlib,io
from unittest.mock import patch,Mock
from tempfile import TemporaryDirectory
def good():
    return dict(freeMB=4000,LIVE=dict.fromkeys(KEYS,0),TEST=dict.fromkeys(KEYS,0))
def fail():raise OSError()
with TemporaryDirectory() as tmp, contextlib.redirect_stdout(io.StringIO()) as messages:
    file=pathlib.Path(tmp)/'status.json'
    file.write_text('broken')
    mock=Mock(LOCK_EX=2,LOCK_NB=4)
    with patch.dict(sys.modules,{'fcntl':mock}):
        assert run(tmp,good)
        first=json.loads(file.read_text())
        assert first['ok'] and first['lastGood']
        assert not run(tmp,fail,lambda _:None)
        stale=json.loads(file.read_text())
        assert stale['totals']==None and stale['lastGood']==first['lastGood']
        assert run(tmp,good) and json.loads(file.read_text())['recovered']
        saved=file.read_bytes()
        with patch('os.replace',side_effect=OSError(28,'write failed')):
            try:run(tmp,good)
            except OSError:pass
            else:raise AssertionError()
        assert file.read_bytes()==saved
        assert set(p.name for p in pathlib.Path(tmp).iterdir())=={'status.json','job.lock'}
        mock.flock.side_effect=BlockingIOError()
        try:run(tmp,good)
        except BlockingIOError:pass
        else:raise AssertionError()
        assert file.read_bytes()==saved
    assert len(messages.getvalue().splitlines())==4
`;
 const res=spawnSync(process.platform==='win32'?'python':'python3',['-I','-B','-c','import sys;exec(sys.stdin.buffer.read(),{"__name__":"test"})'],{input:code,encoding:'utf8',timeout:20000});
 assert.equal(res.status,0,res.stderr);
 const fatal=code.slice(0,code.indexOf('if __name__')).concat("def run(*args):raise OSError(28,'redacted')\n",watchProgram().slice(watchProgram().indexOf('if __name__')));
 const child=spawnSync(process.platform==='win32'?'python':'python3',['-I','-B','-c','import sys;exec(sys.stdin.buffer.read())'],{input:fatal,encoding:'utf8',timeout:20000});
 assert.equal(child.status,1);assert.match(child.stderr,/unavailable: OSError 28/);assert.doesNotMatch(child.stderr,/redacted/);
});

