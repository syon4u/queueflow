import { describe, expect, it } from 'vitest';
import { resolveTarget } from '@/integrations/supabase/config';
import { previewSMSCommand } from '@/lib/smsPreview';

const project = 'synthetic-project';
const staged = { url: 'https://' + project + '.supabase.co', key: 'sb_publishable_synthetic', project, target: 'staging', mode: 'staging' };
const liveProject = 'diadwozorwkzhexhjfgb';
const live = { url: 'https://' + liveProject + '.supabase.co', project: liveProject };

describe('target isolation', () => {
  it.each([
    { url: undefined }, { key: '' }, { key: 'unrecognized-private-token' }, { key: 'sb_secret_synthetic' }, {key: 'x.' + btoa(JSON.stringify({role:'service_role'})) + '.x'}, { project: 'another-project' }, { target: undefined },
    { ...live }, { ...live, target: 'production' }, { mode: 'test' },
    { url: 'http://localhost.example.invalid' }, { url: staged.url + '/functions/v1/sms-webhook' },
  ])('rejects mismatched or incomplete settings (%#)', overrides => {
    expect(() => resolveTarget({ ...staged, ...overrides })).toThrow();
  });
  it('requires deliberate production configuration', () => {
    expect(resolveTarget({ ...staged, ...live, target: 'production', mode: 'production' }).url).toBe(live.url);
    expect(resolveTarget(staged).url).toBe(staged.url);
  });
  it('runs the command preview using only its input', () => {
    expect(previewSMSCommand(' cancel ').response).toContain('sample appointment has been cancelled');
  });
});
