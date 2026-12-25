// 화면과 다른 줄기에서 가야금 음을 짓는다.
import { pluckWave } from './pluck.mjs';

self.onmessage = ({ data: { key, job } }) => {
  const wave = pluckWave(...job);
  self.postMessage({ key, wave }, [wave.buffer]);
};
