const $=id=>document.getElementById(id);
const CHAT_KEY='amareCreativeHistoryAiOnlyV2';
let messages=[],sending=false;
try{
  const stored=JSON.parse(localStorage.getItem(CHAT_KEY)||'[]');
  if(Array.isArray(stored))messages=stored.filter(item=>item&&['user','assistant'].includes(item.role)&&typeof item.text==='string').slice(-40);
}catch{}
function persist(){try{localStorage.setItem(CHAT_KEY,JSON.stringify(messages.slice(-40)));}catch{}}
function render(){
  const transcript=$('chatTranscript'),fragment=document.createDocumentFragment();
  if(!messages.length){const welcome=document.createElement('div');welcome.className='chat-welcome';welcome.innerHTML='<div class="assistant-avatar">A</div><div><h2>How can I help?</h2><p>Ask for an Amharic poem, explore a word, or start a conversation.</p></div>';fragment.append(welcome);}
  messages.forEach(message=>{
    const row=document.createElement('article');row.className=`chat-row ${message.role}`;
    if(message.role==='assistant'){
      const avatar=document.createElement('div');avatar.className='assistant-avatar';avatar.textContent='A';row.append(avatar);
    }
    const bubble=document.createElement('div');bubble.className='chat-bubble';
    if(message.role==='user'){
      const body=document.createElement('div');body.className='chat-message-text';body.textContent=message.text;bubble.append(body);
    }else if(message.pending){
      const label=document.createElement('span');label.className='typing-label';label.textContent=message.text||'Thinking';
      const dots=document.createElement('span');dots.className='typing-dots';dots.innerHTML='<i></i><i></i><i></i>';bubble.append(label,dots);
    }else{
      const body=document.createElement('div');body.className='chat-message-text';body.textContent=message.text;bubble.append(body);
      if(Array.isArray(message.entries)&&message.entries.length){
        const grid=document.createElement('div');grid.className='chat-word-grid';
        message.entries.forEach(entry=>{const word=document.createElement('span');word.textContent=entry.word;grid.append(word);});bubble.append(grid);
      }
      const actions=document.createElement('div');actions.className='chat-message-actions';
      const copy=document.createElement('button');copy.type='button';copy.textContent='Copy';copy.onclick=async()=>{
        try{await navigator.clipboard.writeText([message.text,...(message.entries||[]).map(entry=>entry.word)].join('\n'));$('chatStatus').textContent='Copied response.';}
        catch{$('chatStatus').textContent='Clipboard access is unavailable.';}
      };actions.append(copy);bubble.append(actions);
    }
    row.append(bubble);fragment.append(row);
  });
  transcript.replaceChildren(fragment);transcript.scrollTop=transcript.scrollHeight;
}
function isWordRequest(prompt){
  return /\b(?:find|show|list|search|look\s+up|give(?:\s+me)?)\b.{0,60}\b(?:words?|vocabulary|terms?)\b|\b(?:words?|vocabulary|terms?)\b.{0,50}\b(?:about|for|related\s+to|on)\b/i.test(prompt)
    ||/(?:ቃላት|ቃል).{0,50}(?:ፈልግ|አሳየኝ|ዘርዝር|አግኝ)|(?:ፈልግ|አሳየኝ|ዘርዝር|አግኝ).{0,50}(?:ቃላት|ቃል)/u.test(prompt);
}
async function readJson(response){
  const type=response.headers.get('content-type')||'';
  if(!type.toLowerCase().includes('json'))throw Error(`The server returned a non-JSON page (HTTP ${response.status}). Please try again.`);
  const result=await response.json();if(!response.ok)throw Error(result.error||`Request failed (HTTP ${response.status}).`);return result;
}
async function sendMessage(){
  if(sending)return;
  const prompt=$('chatPrompt').value.trim();if(!prompt)return;
  sending=true;$('chatSend').disabled=true;$('chatClear').disabled=true;$('chatPrompt').disabled=true;
  const selectedMode=$('chatMode').value,wordList=selectedMode==='words'||(selectedMode==='chat'&&isWordRequest(prompt));
  const user={role:'user',text:prompt};messages.push(user);
  const assistant={role:'assistant',text:'Thinking',pending:true};messages.push(assistant);persist();render();
  $('chatPrompt').value='';$('chatStatus').textContent=wordList?'Finding Amharic words…':'Preparing your response…';
  try{
    const history=messages.slice(0,-2).slice(-10).map(({role,text})=>({role,text}));
    let result=await readJson(await fetch('/api/creative/write',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      prompt,scope:'ai',language:$('chatLanguage').value,content_type:wordList?'words':selectedMode,history,
      limit:100,word_length:'',sense_filter:''
    })}));
    if(result.job_id){
      const url='/api/creative/search-jobs/'+encodeURIComponent(result.job_id);
      while(true){
        await new Promise(resolve=>setTimeout(resolve,1200));const job=await readJson(await fetch(url));
        if(job.status==='complete'){result=job.result;break;}
        if(job.status==='failed')throw Error(job.error||'The assistant could not complete this reply.');
        assistant.text=job.stage||'Thinking';render();
      }
    }
    assistant.pending=false;assistant.mode=result.mode||'ai-writing';assistant.entries=result.entries||[];
    assistant.text=result.mode==='ai-word-list'?result.text||'Amharic words generated by AI.':result.text||'I could not create a response. Please try again.';
    $('chatStatus').textContent=result.mode==='ai-word-list'?`Found ${assistant.entries.length.toLocaleString()} Amharic words.`:'Response ready.';
  }catch(error){assistant.pending=false;assistant.text=error.message;$('chatStatus').textContent='The response could not be completed.';}
  finally{persist();render();sending=false;$('chatSend').disabled=false;$('chatClear').disabled=false;$('chatPrompt').disabled=false;$('chatPrompt').focus();}
}
$('chatSend').onclick=sendMessage;
$('chatPrompt').addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();sendMessage();}});
$('chatPrompt').addEventListener('input',()=>{$('chatPrompt').style.height='auto';$('chatPrompt').style.height=Math.min($('chatPrompt').scrollHeight,180)+'px';});
$('chatClear').onclick=()=>{messages=[];persist();render();$('chatStatus').textContent='New conversation started.';$('chatPrompt').focus();};
document.querySelectorAll('.chat-suggestions [data-prompt]').forEach(button=>button.onclick=()=>{$('chatPrompt').value=button.dataset.prompt;$('chatPrompt').focus();});
render();$('chatPrompt').focus();
