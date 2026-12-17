'use strict';
const {schemaTurn}=require('./office-schema-turn.cjs');

const disabledFeatures=['shell_tool','view_image','code_mode','code_mode_only','apps','plugins','hooks','image_generation','multi_agent','multi_agent_v2','memories'];
function mailServerArgs(){
  return ['app-server','--stdio',...disabledFeatures.flatMap(name=>['--disable',name]),
    '-c','model_provider="openai"','-c','forced_login_method="chatgpt"','-c','approval_policy="never"',
    '-c','mcp_servers={}','-c','history.persistence="none"','-c','project_doc_max_bytes=0',
    '-c','skills.include_instructions=false','-c','web_search="disabled"','-c','analytics.enabled=false'];
}
function mailTurn(providerError){
  return schemaTurn(providerError,{ai:'MAIL_PLAN',timeout:'MAIL_TIMEOUT'},{mail:true});
}
module.exports={mailServerArgs,mailTurn};
