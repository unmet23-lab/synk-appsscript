'use strict';

// 모델에 보낸 프롬프트 사본과 도구 결과에는 사용자 글이 인용될 수 있다.
// 실제 사용자 입력 이벤트만 Claude의 사람 줄로 바꾼 뒤 같은 판정과 가리기를 거친다.
const 객체 = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const 건넘 = { 종류: '건넘', o: null, 표식: false };

const 코덱스기록 = new Set(['session_meta', 'turn_context', 'world_state', 'token_usage_record', 'compacted']);
const 코덱스사건 = new Set([
  'task_started', 'task_complete', 'turn_started', 'turn_complete', 'turn_aborted', 'token_count',
  'thread_settings_applied', 'thread_goal_updated', 'agent_reasoning', 'agent_reasoning_raw_content',
  'agent_message_delta', 'agent_reasoning_delta', 'exec_command_begin', 'exec_command_end',
  'patch_apply_begin', 'patch_apply_end', 'context_compacted', 'error', 'warning',
]);
const 코덱스항목 = new Set([
  'Reasoning', 'Extension', 'ImageView', 'FunctionCallOutput', 'CollabAgentToolCall',
  'SubAgentActivity', 'WebSearch', 'Plan', 'ContextCompaction', 'ImageGeneration',
]);
const 코덱스응답 = new Set([
  'reasoning', 'function_call_output', 'custom_tool_call_output', 'additional_tools',
  'compaction', 'configuration_update', 'agent_message', 'web_search_call',
]);
const 제미나이기록 = new Map([
  ['GENERIC', 'MODEL'], ['SYSTEM_MESSAGE', 'SYSTEM'], ['ERROR_MESSAGE', 'SYSTEM'], ['CHECKPOINT', 'SYSTEM'],
]);

function 코덱스블록(내용, 사람) {
  if (!Array.isArray(내용)) return null;
  const 블록 = [];
  for (const b of 내용) {
    if (!객체(b)) return null;
    if (b.type === (사람 ? 'text' : 'Text') && typeof b.text === 'string') 블록.push({ type: 'text', text: b.text });
    else if (사람 && ['image', 'local_image', 'localImage'].includes(b.type)) 블록.push({ type: 'image' });
    else return null;
  }
  return 블록;
}

function 어댑터판정(o, 형식, 줄판정, 이름보기) {
  const 시간 = o?.[형식 === 'Antigravity' ? 'created_at' : 'timestamp'];
  const 모름 = (이름) => ({ 종류: '모름', o: { timestamp: 시간 }, 까닭: '꼴', 이름: 이름보기(이름), 표식: false });
  const 사람 = (content, uuid) => 줄판정({ type: 'user', origin: { kind: 'human' }, message: { content }, timestamp: 시간, uuid });
  const 답 = (content) => 줄판정({ type: 'assistant', message: { content }, timestamp: 시간 });
  const 도구 = (name, input = {}) => ({ type: 'tool_use', name, input });
  if (!객체(o)) return 모름('record');

  if (형식 === 'Antigravity') {
    if (o.type === 'USER_INPUT' && o.source === 'USER_EXPLICIT') {
      if (typeof o.content !== 'string') return 모름('USER_INPUT');
      if (o.truncated_fields !== undefined && (!Array.isArray(o.truncated_fields) || o.truncated_fields.includes('content'))) return 모름('truncated_fields');
      let 글 = o.content;
      if (글.startsWith('<USER_REQUEST>')) {
        // 메타데이터에서 요청 태그를 인용해도 사용자 본문에 섞이지 않게 봉투 경계에서 끊는다.
        const 경계 = /<\/USER_REQUEST>\s*(?=<ADDITIONAL_METADATA>|<USER_SETTINGS_CHANGE>|$)/.exec(글);
        if (!경계) return 모름('USER_REQUEST');
        글 = 글.slice('<USER_REQUEST>'.length, 경계.index);
      }
      const 내용 = [{ type: 'text', text: 글 }];
      if (o.media !== undefined) {
        if (!Array.isArray(o.media)) return 모름('media');
        for (const m of o.media) {
          if (typeof m?.mime_type !== 'string') return 모름('media');
          내용.push({ type: m.mime_type.startsWith('image/') ? 'image' : 'document' });
        }
      }
      return 사람(내용, Number.isSafeInteger(o.step_index) ? String(o.step_index) : undefined);
    }
    if (o.type === 'PLANNER_RESPONSE' && o.source === 'MODEL') {
      const 내용 = [];
      if (typeof o.content === 'string') 내용.push({ type: 'text', text: o.content });
      if (o.tool_calls !== undefined) {
        if (!Array.isArray(o.tool_calls)) return 모름('tool_calls');
        for (const c of o.tool_calls) {
          if (typeof c?.name !== 'string') return 모름('tool_calls');
          내용.push(도구(c.name, { command: c.args?.CommandLine, file_path: c.args?.TargetFile }));
        }
      }
      return 답(내용);
    }
    return 제미나이기록.has(o.type) && 제미나이기록.get(o.type) === o.source ? 건넘 : 모름(o.type);
  }

  if (형식 !== 'Codex') return 모름('format');
  if (코덱스기록.has(o.type)) return 건넘;
  const p = o.payload;
  if (!객체(p)) return 모름('payload');
  // 에이전트 사이 전달의 표지. trigger_turn 참거짓 하나만 있을 때만 넘기고, 칸이 늘면 글이 실렸을 수 있으니 막는다.
  if (o.type === 'inter_agent_communication_metadata') {
    return Object.keys(p).length === 1 && typeof p.trigger_turn === 'boolean' ? 건넘 : 모름(o.type);
  }
  if (o.type === 'event_msg') {
    if (p.type === 'user_message') {
      if (typeof p.message !== 'string') return 모름(p.type);
      const 내용 = [{ type: 'text', text: p.message }];
      for (const 첨부 of [p.images, p.local_images]) {
        if (첨부 == null) continue;
        if (!Array.isArray(첨부)) return 모름(p.type);
        for (const 그림 of 첨부) {
          if (typeof 그림 !== 'string') return 모름(p.type);
          내용.push({ type: 'image' });
        }
      }
      return 사람(내용);
    }
    if (p.type === 'agent_message') return typeof p.message === 'string' ? 답([{ type: 'text', text: p.message }]) : 모름(p.type);
    if (p.type !== 'item_completed') return 코덱스사건.has(p.type) ? 건넘 : 모름(p.type);
    const item = p.item;
    if (!객체(item)) return 모름('item');
    if (item.type === 'UserMessage' || item.type === 'AgentMessage') {
      const 사람인가 = item.type === 'UserMessage';
      const 내용 = 코덱스블록(item.content, 사람인가);
      if (!내용) return 모름(item.type);
      return 사람인가 ? 사람(내용, item.id) : 답(내용);
    }
    // 완료 사건에만 있는 명령을 센다. 모델의 function_call 사본은 아래에서 건넌다.
    if (item.type === 'CommandExecution') {
      const 명령 = Array.isArray(item.command) ? item.command.join(' ') : item.command;
      return 답([도구('exec_command', { command: 명령 })]);
    }
    if (item.type === 'FileChange') {
      if (item.status === 'failed' || item.status === 'declined') return 건넘;
      if (item.status !== 'completed' || !객체(item.changes)) return 모름(item.type);
      const 고친경로 = [];
      for (const [경로, 변경] of Object.entries(item.changes)) {
        if (!경로 || !객체(변경) || !['add', 'update', 'delete'].includes(변경.type)) return 모름(item.type);
        if (변경.move_path != null && typeof 변경.move_path !== 'string') return 모름(item.type);
        고친경로.push(변경.move_path || 경로);
      }
      // 실제 호출은 별도의 function_call 줄에 있다. 완료 결과에서는 파일 경로만 가져온다.
      return { ...답([]), 고친경로 };
    }
    if (item.type === 'McpToolCall' && typeof item.tool === 'string') return 답([도구(item.tool)]);
    return 코덱스항목.has(item.type) ? 건넘 : 모름(item.type);
  }
  if (o.type === 'response_item') {
    if (p.type === 'message') return ['user', 'developer', 'system', 'assistant'].includes(p.role) ? 건넘 : 모름('role');
    if (p.type === 'function_call' || p.type === 'custom_tool_call') {
      if (typeof p.name !== 'string') return 모름(p.type);
      if (p.name === 'exec_command' || p.name.startsWith('mcp__')) return 건넘;
      return 답([도구(p.name)]);
    }
    return 코덱스응답.has(p.type) ? 건넘 : 모름(p.type);
  }
  return 모름(o.type);
}

module.exports = { 어댑터판정 };
