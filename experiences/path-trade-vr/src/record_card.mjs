// "My live shift record" card of the export trade. Drawing, saving and sharing live in path-vr-shared/job_record_card.mjs.
import { defineJobRecordCard } from '../../path-vr-shared/job_record_card.mjs?v=1';
import { personName, tr } from './i18n_hints.mjs?v=5';

export * from '../../path-vr-shared/job_record_card.mjs?v=1';

export const { buildRecordCardModel } = defineJobRecordCard({ tr, personName });
