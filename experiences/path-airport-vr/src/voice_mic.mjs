// Microphone and on-device speech recognition, shared by every workplace (path-vr-shared/voice_mic.mjs).
import { createVoiceMic as createSharedVoiceMic } from '../../path-vr-shared/voice_mic.mjs?v=1';

export { defaultSpeechBase } from '../../path-vr-shared/voice_mic.mjs?v=1';

// A stop or cancel that closed the audio context is not a model failure at the airport desk.
export const createVoiceMic = (options = {}) => createSharedVoiceMic({ attachFailure: 'model', ...options });
