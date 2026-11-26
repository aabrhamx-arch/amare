const $=id=>document.getElementById(id);
let analyzed=false, gTotal=0, mTotal=0;
const formats=[["docx","Word (.docx)"],["pdf","PDF"],["xlsx","Excel (.xlsx)"],["csv","CSV"],["txt","Text (.txt)"],["accdb","Access Database (.accdb)"]];
document.querySelectorAll(".format").forEach(sel=>formats.forEach(([v,t])=>{const o=document.createElement("option");o.value=v;o.textContent=t;sel.appendChild(o)}));
function payload(){return {alphabet:$("alphabet").value,min_length:Number($("min").value),max_length:Number($("max").value)}}
async function post(url,data){const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});const j=await r.json();if(!r.ok)throw Error(j.error||"Request failed");return j}
function showTable(id,rows,start){
  // Render each generated combination as an individual tile, matching the requested grid design.
  const grid=document.createElement("div");
  grid.className="combination-grid";
  grid.setAttribute("role","list");
  rows.forEach((value,i)=>{
    const tile=document.createElement("div");
    tile.className="combination-tile";
    tile.setAttribute("role","listitem");
    tile.title=`Result ${(start+i+1).toLocaleString()}`;
    tile.textContent=value;
    grid.appendChild(tile);
  });
  $(id).replaceChildren(grid);
}
$("analyze").onclick=async()=>{try{const j=await post("/api/analyze",payload());analyzed=true;gTotal=j.total;$("status").textContent=`${j.unique_count} unique symbols (${j.duplicates_removed} duplicates removed)`;$("counts").textContent=j.counts.map(x=>`${x.length} symbols: ${x.count.toLocaleString()} results`).join("\n")+`\nTOTAL: ${j.total.toLocaleString()} combinations, lengths ${j.min_length}–${j.max_length}.`;$("gstart").value=1;$("ginfo").textContent="Ready to generate."}catch(e){analyzed=false;$("status").textContent=e.message}};
async function loadGenerated(){try{if(!analyzed)await $("analyze").onclick();if(!analyzed)return;const start=Number($("gstart").value)-1,limit=Number($("glimit").value),j=await post("/api/generated",{...payload(),start,limit});gTotal=j.total;showTable("generated",j.results,start);$("ginfo").textContent=`Showing ${(j.start+1).toLocaleString()}–${j.end.toLocaleString()} of ${j.total.toLocaleString()} generated combinations.`;$("gprev").disabled=start===0;$("gnext").disabled=!j.has_more}catch(e){$("ginfo").textContent=e.message}}
$("generate").onclick=loadGenerated;
$("gprev").onclick=()=>{$("gstart").value=Math.max(1,Number($("gstart").value)-Number($("glimit").value));loadGenerated()};
$("gnext").onclick=()=>{$("gstart").value=Number($("gstart").value)+Number($("glimit").value);loadGenerated()};
async function loadMeaningful(){try{if(!analyzed)await $("analyze").onclick();if(!analyzed)return;const start=Number($("mstart").value)-1,limit=Number($("mlimit").value),j=await post("/api/meaningful",{...payload(),start,limit});mTotal=j.total;showTable("meaningful",j.results,start);$("mstatus").textContent=`${j.total.toLocaleString()} meaningful matches found in the built-in dictionary.`; $("mcount").textContent=j.total.toLocaleString();$("minfo").textContent=j.total?`Showing ${(j.start+1).toLocaleString()}–${j.end.toLocaleString()} of ${j.total.toLocaleString()} meaningful words.`:"No built-in dictionary words match these entered symbols and selected lengths.";$("mprev").disabled=start===0;$("mnext").disabled=!j.has_more}catch(e){$("mstatus").textContent=e.message}}
$("filter").onclick=()=>{$("mstart").value=1;loadMeaningful()};
$("mprev").onclick=()=>{$("mstart").value=Math.max(1,Number($("mstart").value)-Number($("mlimit").value));loadMeaningful()};
$("mnext").onclick=()=>{$("mstart").value=Number($("mstart").value)+Number($("mlimit").value);loadMeaningful()};
function wireDownload(btn,kind,format,amount,all){$(btn).onclick=async()=>{try{if(!analyzed)await $("analyze").onclick();if(!analyzed)return;const data={...payload(),kind,format:$(format).value,amount:Number($(amount).value),export_all:$(all).checked,start:(Number(kind==="generated"?$("gstart").value:$("mstart").value)||1)-1};const r=await fetch("/api/export",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});if(!r.ok){const j=await r.json();throw Error(j.error||"Export failed")}const blob=await r.blob(),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=`${kind}_${data.min_length}-to-${data.max_length}.${data.format}`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e){alert(e.message)}}}
wireDownload("gdownload","generated","gformat","gamount","gall");
wireDownload("mdownload","meaningful","mformat","mamount","mall");

// Full-dataset downloads use native form submissions so the browser saves the
// response as it streams; JavaScript does not buffer a multi-million-row file.
function submitBulkDownload(endpoint, kind, format, batchSize) {
  if (!analyzed) { alert("Please calculate combinations first."); return; }
  const form=document.createElement("form");
  form.method="POST"; form.action=endpoint; form.target="download-frame"; form.style.display="none";
  const values={...payload(),kind,format};
  if (batchSize !== undefined) values.batch_size=Number(batchSize);
  Object.entries(values).forEach(([name,value])=>{
    const input=document.createElement("input"); input.type="hidden"; input.name=name; input.value=String(value); form.appendChild(input);
  });
  document.body.appendChild(form); form.submit(); form.remove();
}
$("gzip").onclick=()=>submitBulkDownload("/api/export-zip","generated",$("gzipformat").value,$("zipbatch").value);
$("glarge").onclick=()=>submitBulkDownload("/api/export-all-stream","generated",$("glargeformat").value);
$("mzip").onclick=()=>submitBulkDownload("/api/export-zip","meaningful",$("mzipformat").value,$("mzipbatch").value);
$("mlarge").onclick=()=>submitBulkDownload("/api/export-all-stream","meaningful",$("mlargeformat").value);
