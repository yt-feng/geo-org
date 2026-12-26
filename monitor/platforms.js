const names = {
  doubao:'豆包', deepseek:'DeepSeek', yuanbao:'腾讯元宝', qianwen:'千问',
  wenxin:'文心一言', zhipu:'智谱清言', xunfei:'讯飞星火', metaso:'秘塔 AI 搜索',
  kimi:'Kimi', xiaohongshu:'小红书点点', doubao_app:'豆包 App', qianwen_app:'千问 App', yuanbao_app:'腾讯元宝 App',
  chatgpt:'ChatGPT', gemini:'Gemini', claude:'Claude', perplexity:'Perplexity',
  copilot:'Copilot', grok:'Grok', 'google-ai-mode':'Google AI Mode', 'google-ai-overview':'Google AI 概览'
};
export function platformName(id){return Object.hasOwn(names,id) ? names[id] : id}
export const catalog = Object.keys(names).map((platform,i)=>({
  platform, region:i<13?'domestic':'overseas', platform_status:'unknown', p1_credits:null, p2_credits:null
}));
