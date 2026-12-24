// Microphone and on-device speech recognition, shared by every workplace (path-vr-shared/voice_mic.mjs).
import { createVoiceMic as createSharedVoiceMic } from '../../path-vr-shared/voice_mic.mjs?v=1';

export { defaultSpeechBase } from '../../path-vr-shared/voice_mic.mjs?v=1';

// The hotel desk keeps its status line as it is when the capture worklet cannot attach.
export const createVoiceMic = (options = {}) => createSharedVoiceMic({ attachFailure: 'silent', ...options });
