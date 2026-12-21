const demoSubjects = [
  { id:"mathematics", name:"Mathematics", lectures:8, cards:18, progress:72, last:"Today", confidence:3, exam:"2026-02-14" },
  { id:"physics", name:"Physics", lectures:6, cards:12, progress:58, last:"Yesterday", confidence:2, exam:"2026-02-18" },
  { id:"chemistry", name:"Chemistry", lectures:9, cards:24, progress:64, last:"Dec 15", confidence:2, exam:"2026-02-20" },
  { id:"computer-science", name:"Computer Science", lectures:5, cards:9, progress:41, last:"Dec 12", confidence:4, exam:"2026-02-24" }
];

function initSubjects() {
  const list=document.querySelector("#subject-list"); const search=document.querySelector("#subject-search"); const empty=document.querySelector("#subject-empty");
  if(!list) return;
  const render=()=>{ const query=search.value.trim().toLowerCase(); list.replaceChildren(); let count=0;
    demoSubjects.filter(s=>s.name.toLowerCase().includes(query)).forEach(s=>{ count++; const a=document.createElement("a"); a.className="batch2-card app-card"; a.href=`subject.html?subject=${encodeURIComponent(s.id)}&v=2`; a.innerHTML=`<h2>${s.name}</h2><p>${s.lectures} sample lectures · ${s.cards} cards due</p><p>Confidence ${s.confidence}/5 · Exam ${new Date(s.exam+"T12:00:00").toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"})}</p><p>Last studied ${s.last}</p><div class="batch2-progress"><span style="width:${s.progress}%"></span></div><p>${s.progress}% demo progress</p>`; list.append(a); });
    empty.classList.toggle("visible",count===0);
  }; search.addEventListener("input",render); render();
}

function initSubject() {
  if(!document.querySelector("#subject-title")) return;
  const params=new URLSearchParams(location.search);
  const subjects={
    mathematics:{name:"Mathematics",confidence:3,exam:"2026-02-14",progress:72,lectures:8,cards:18,doubts:2,topics:[["Calculus","Teacher stressed interpreting the chain rule and setting definite limits.",["Use derivative rules at each nested step.","Check units and bounds in word problems."],"Lecture: Derivative Applications"],["Probability","Mock tests showed confusion around conditional probability.",["Write the event set before applying a formula.","Check whether events are independent."],"Lecture: Conditional Probability"],["Mock-test weak areas","Revisit limits and sign changes in applied questions.",["Check asymptotic behavior.","Verify answers by substitution."],"Open sample review"]],doubt:"Conditional probability"},
    physics:{name:"Physics",confidence:2,exam:"2026-02-18",progress:58,lectures:6,cards:12,doubts:2,topics:[["Mechanics","Teacher stressed free-body diagrams and sign conventions.",["Resolve forces by component.","Choose a clear positive direction."],"Lecture: Forces and Motion"],["Electricity","Check circuit assumptions before selecting a formula.",["Label current direction.","Track voltage across every branch."],"Lecture: Circuit Fundamentals"],["Mock-test weak areas","Revisit units and vector direction in mixed problems.",["Convert units before calculating.","Separate magnitude from direction."],"Open sample review"]],doubt:"Circuit sign conventions"},
    chemistry:{name:"Chemistry",confidence:2,exam:"2026-02-20",progress:64,lectures:7,cards:24,doubts:3,topics:[["Stereochemistry","Teacher stressed R/S priority and symmetry checks.",["Compare atoms at the first point of difference.","Reverse the assignment if group 4 points toward you."],"Open Chirality lecture"],["Reaction mechanisms","Compare reaction order and stereochemical outcomes.",["SN1: carbocation intermediate.","SN2: concerted backside attack."],"Open SN1/SN2 lecture"],["Mock-test weak areas","Revisit Meso compounds and assign priorities with caution.",["Check internal symmetry.","Review priority ties."],"Open sample review"]],doubt:"Meso compounds"},
    "computer-science":{name:"Computer Science",confidence:4,exam:"2026-02-24",progress:41,lectures:5,cards:9,doubts:1,topics:[["Algorithms","Teacher stressed complexity reasoning and base cases.",["State time and space complexity clearly.","Verify recursion terminates."],"Lecture: Recursion Fundamentals"],["Data structures","Compare lookup, insertion and traversal tradeoffs.",["Choose the operation profile first.","Identify worst-case behavior."],"Lecture: Lists and Trees"],["Mock-test weak areas","Revisit loop invariants and edge cases.",["Test empty and one-item inputs.","Track state on every iteration."],"Open sample review"]],doubt:"Recursion base cases"}
  };
  const subject=subjects[params.get("subject")]||subjects.chemistry;
  document.querySelector("#subject-title").textContent=subject.name;
  const progressCard=document.querySelector(".batch2-main > .batch2-card");
  if(progressCard){progressCard.querySelector("h2").textContent=`Demo progress: ${subject.progress}%`;progressCard.querySelector(".batch2-progress span").style.width=`${subject.progress}%`;progressCard.querySelector("p").textContent=`${subject.lectures} lectures · ${subject.cards} cards due · ${subject.doubts} open doubts`;const confidence=progressCard.querySelector("#subject-confidence");const exam=progressCard.querySelector("#subject-exam");if(confidence)confidence.textContent=`Confidence: ${subject.confidence}/5`;if(exam)exam.textContent=`Exam date: ${new Date(subject.exam+"T12:00:00").toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"})}`;}
  const details=[...document.querySelectorAll(".topic-details")];
  details.forEach((detail,index)=>{const [title,stressed,points,reference]=subject.topics[index];if(!title)return;detail.querySelector("summary").textContent=title;const body=detail.querySelector(".topic-body");const linkHtml=index===2
    ? `<a href="mock-test-review.html">${reference}</a>`
    : subject.name=== "Chemistry"
      ? `<a href="${index===1?"lecture-detail.html?topic=CHEM%20241&lecture=sn1&from=subject&v=4":"lecture-detail.html?topic=CHEM%20241&from=subject&v=4"}">${reference}</a>`
      : `<span>No matching sample lecture exists for this subject in this preview.</span>`;
    body.innerHTML=`<p>${stressed}</p><ul>${points.map(point=>`<li>${point}</li>`).join("")}</ul>${linkHtml}`;});
  const doubtCard=document.querySelector(".batch2-detail-grid aside .batch2-card");
  if(doubtCard){doubtCard.querySelector("h3").textContent=subject.doubt;doubtCard.querySelector("p").textContent="No answer selected · Open from revision guide.";}
  document.querySelector("#mock-review-link")?.setAttribute("href","mock-test-review.html");
}

function initMockReview() {
  const upload=document.querySelector("#mock-upload"); if(!upload) return;
  const preview=document.querySelector("#mock-preview"); const previewImage=document.querySelector("#mock-preview-image"); const remove=document.querySelector("#remove-mock-image"); const form=document.querySelector("#mock-upload-form"); const feedback=document.querySelector("#mock-feedback"); let objectUrl=null;
  upload.addEventListener("change",()=>{ const file=upload.files?.[0]; if(objectUrl) URL.revokeObjectURL(objectUrl); objectUrl=null; preview.hidden=true; if(!file)return; if(!file.type.startsWith("image/")){upload.value=""; feedback.textContent="Choose an image file for the mock test.";return;} if(file.size>10*1024*1024){upload.value=""; feedback.textContent="Choose an image smaller than 10 MB.";return;} objectUrl=URL.createObjectURL(file); previewImage.src=objectUrl; preview.hidden=false; feedback.textContent="Image preview ready. No file was uploaded."; });
  remove.addEventListener("click",()=>{ upload.value=""; if(objectUrl)URL.revokeObjectURL(objectUrl); preview.hidden=true; feedback.textContent="Selected image removed."; });
  form.addEventListener("submit",e=>{e.preventDefault(); const text=document.querySelector("#mock-question-text").value.trim(); if(!upload.files?.[0]&&!text){feedback.textContent="Add at least one question source: an image or pasted question text.";return;} feedback.textContent="Showing a clearly labelled sample review. No uploaded content was graded."; feedback.className="batch2-feedback success"; document.querySelector("#mock-upload-state").hidden=true; document.querySelector("#mock-results-state").hidden=false; window.scrollTo({top:0,behavior:"smooth"});});
}

const askQuestions={
  chirality:{match:/chiral|r\/s|configuration|meso/i,title:"Cahn–Ingold–Prelog R/S Rules",subject:"CHEM 241",snippet:"Rank substituents by atomic number and check the first point of difference.",response:"For an R/S assignment, rank substituents from highest to lowest atomic number, orient the lowest-priority group away, then trace 1 → 2 → 3. Clockwise is R and counterclockwise is S. Reverse the result if group 4 points toward you."},
  equilibrium:{match:/nash|equilibrium|dominant|game/i,title:"Nash Equilibrium & Dominant Strategies",subject:"ECON 204",snippet:"A Nash equilibrium is a strategy profile where each player is making a best response.",response:"Check each player’s possible unilateral change. If no player can improve their payoff by changing alone, the strategy profile is a Nash equilibrium. A dominant strategy is always a best response, regardless of the other player’s choice."}
};
function initAsk() {
  const form=document.querySelector("#ask-form"); if(!form)return; const input=document.querySelector("#ask-input"); const log=document.querySelector("#chat-log"); const empty=document.querySelector("#chat-empty");
  const add=(text,type,citation)=>{empty.hidden=true;const message=document.createElement("article");message.className=`chat-message ${type}`;message.textContent=text;if(citation){const link=document.createElement("a");link.className="chat-citation";link.href=`lecture-detail.html?topic=${encodeURIComponent(citation.subject)}&from=ask&v=4`;link.textContent=`Source: ${citation.title} · ${citation.subject} · ${citation.snippet}`;message.append(link);}log.append(message);log.scrollTop=log.scrollHeight;};
  form.addEventListener("submit",e=>{e.preventDefault();const text=input.value.trim();if(!text){document.querySelector("#ask-feedback").textContent="Enter a question before sending.";return;}document.querySelector("#ask-feedback").textContent="";add(text,"user");input.value="";const key=Object.keys(askQuestions).find(k=>askQuestions[k].match.test(text));const answer=askQuestions[key]||{title:"No matching sample lecture",subject:"Demo",snippet:"No verified matching concept in this preview.",response:"This is a demo assistant response. I do not have enough sample lecture context to answer that question reliably. Review the available lecture material instead."};add(`Demo response: ${answer.response}`,"assistant",answer.title!="No matching sample lecture"?answer:null);});
  input.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();form.requestSubmit();}}); document.querySelectorAll("[data-example-question]").forEach(b=>b.addEventListener("click",()=>{input.value=b.dataset.exampleQuestion;form.requestSubmit();}));
}

const searchItems=[
 {type:"Lectures",title:"Chirality & Optical Activity",subject:"CHEM 241",text:"Cahn–Ingold–Prelog priorities, R/S configuration, meso compounds",topic:"CHEM 241",href:"lecture-detail.html?topic=CHEM%20241&from=search&v=4"},
 {type:"Lectures",title:"Nash Equilibrium & Dominant Strategies",subject:"ECON 204",text:"Best responses, strategy profiles and dominant strategies",topic:"ECON 204",href:"lecture-detail.html?topic=ECON%20204&from=search&v=4"},
 {type:"Topics",title:"Meso Compounds",subject:"Chemistry",text:"Internal symmetry makes stereoisomers achiral",topic:"CHEM 241",href:"lecture-detail.html?topic=CHEM%20241&from=search&v=4"},
 {type:"Cards",title:"R/S Configuration",subject:"CHEM 241",text:"Review lowest-priority orientation and stereochemistry",topic:"CHEM 241",href:"cards-review.html?from=search"}
];
function highlight(text,query){if(!query)return text;const safe=query.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");return text.replace(new RegExp(`(${safe})`,"ig"),'<mark class="search-highlight">$1</mark>');}
function initSearch(){const input=document.querySelector("#global-search");if(!input)return;const initialQuery=new URLSearchParams(location.search).get("q");if(initialQuery)input.value=initialQuery;const clear=document.querySelector("#clear-search");const recent=document.querySelector("#recent-searches");const initial=document.querySelector("#search-empty");const results=document.querySelector("#search-results");const render=()=>{const q=input.value.trim().toLowerCase(); results.replaceChildren(); if(!q){initial.hidden=false;return;}initial.hidden=true;let found=0;["Lectures","Topics","Cards"].forEach(type=>{const matches=searchItems.filter(i=>i.type===type&&(i.title+i.subject+i.text).toLowerCase().includes(q));if(!matches.length)return;found+=matches.length;const group=document.createElement("section");group.className="search-result-group";group.innerHTML=`<h2>${type} · demo results</h2>`;matches.forEach(i=>{const a=document.createElement("a");a.className="search-result app-card";a.href=i.href;a.innerHTML=`<h3>${highlight(i.title,q)}</h3><p>${i.subject}</p><p>${highlight(i.text,q)}</p>`;group.append(a);});results.append(group);});if(!found){const empty=document.createElement("p");empty.className="batch2-empty visible";empty.textContent="No demo content matches your search.";results.append(empty);}try{const items=JSON.parse(localStorage.getItem("kognitpod-searches")||"[]");recent.textContent=items.length?`Recent: ${items.slice(0,3).join(" · ")}`:"Recent searches will appear here.";}catch{} };input.addEventListener("input",render);input.addEventListener("keydown",e=>{if(e.key!=="Enter")return;const q=input.value.trim();if(!q)return;try{const items=JSON.parse(localStorage.getItem("kognitpod-searches")||"[]");localStorage.setItem("kognitpod-searches",JSON.stringify([q,...items.filter(x=>x!==q)].slice(0,5)));}catch{}render();});clear.addEventListener("click",()=>{input.value="";render();input.focus();});document.querySelectorAll("[data-suggested]").forEach(b=>b.addEventListener("click",()=>{input.value=b.dataset.suggested;render();}));render();}

function initCalendar(){const grid=document.querySelector("#calendar-grid");if(!grid)return;let weekOffset=0;const label=document.querySelector("#week-label");const events=[{day:0,title:"ECON 204 · Class",type:"class"},{day:1,title:"CHEM 241 · Class",type:"class"},{day:2,title:"Problem set · Deadline",type:"deadline"},{day:3,title:"Physics quiz · Exam",type:"exam"},{day:4,title:"CS Lab · Class",type:"class"},{day:1,title:"ECON 204 · Personal study",type:"study"},{day:3,title:"CHEM 241 · Personal study",type:"study"}];try{const saved=JSON.parse(localStorage.getItem("kognitpod-local-timetable-v1")||"null");const namesForSaved=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];saved?.classes?.forEach(entry=>{entry.days?.forEach(day=>{const dayIndex=namesForSaved.indexOf(day);if(dayIndex>=0)events.push({day:(dayIndex+6)%7,title:`${entry.subject} · ${entry.start}-${entry.end} · Class`,type:"class"});});});}catch{}const names=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];function render(){const base=new Date();base.setDate(base.getDate()-((base.getDay()+6)%7)+weekOffset*7);label.textContent=`Week of ${base.toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"})}`;grid.replaceChildren();for(let i=0;i<7;i++){const date=new Date(base);date.setDate(base.getDate()+i);const day=document.createElement("section");day.className="calendar-day app-card"+(date.toDateString()==new Date().toDateString()?" is-today":"");day.innerHTML=`<h3>${names[i]} ${date.getDate()}</h3>`;events.filter(e=>e.day===i).forEach(e=>{const event=document.createElement("p");event.className=`calendar-event ${e.type}`;event.textContent=e.title;day.append(event);});grid.append(day);}}document.querySelector("#previous-week").addEventListener("click",()=>{weekOffset--;render();});document.querySelector("#next-week").addEventListener("click",()=>{weekOffset++;render();});document.querySelector("#copy-subscription").addEventListener("click",async()=>{const text=document.querySelector("#sample-subscription-url").textContent;try{await navigator.clipboard.writeText(text);document.querySelector("#copy-feedback").textContent="Demo link copied.";}catch{document.querySelector("#copy-feedback").textContent="Clipboard unavailable. Select the demo URL manually.";}});render();}

function initInsights(){
 if(!document.querySelector("#insights-empty-toggle"))return;
 const minutes=document.querySelector("#insights-minutes");
 const tasks=document.querySelector("#insights-tasks");
 const cards=document.querySelector("#insights-cards");
 let completedTasks=0;
 try { const manual=JSON.parse(localStorage.getItem("kognitpod-manual-tasks-v1")||"[]"); completedTasks+=manual.filter(task=>task.completed).length; } catch {}
 try { const states=JSON.parse(localStorage.getItem("kognitpod-sample-task-state-v1")||"{}"); completedTasks+=Object.values(states).filter(Boolean).length; } catch {}
 if(tasks) tasks.textContent=String(completedTasks);
 let reviewedCards=0;
 try { const reviews=JSON.parse(localStorage.getItem("kognitpod-card-reviews-v1")||"{}"); reviewedCards=Object.values(reviews).reduce((total,entry)=>total+(entry.reviewCount||0),0); } catch {}
 if(cards) cards.textContent=String(reviewedCards);
 import("./src/stores/local-recording-store.js").then(({listLocalRecordings})=>listLocalRecordings()).then(recordings=>{
   const totalMilliseconds=recordings.reduce((total,recording)=>total+(Number(recording.metadata?.durationMilliseconds)||0),0);
   if(minutes) minutes.textContent=String(Math.round(totalMilliseconds/60000));
 }).catch(()=>{ if(minutes) minutes.textContent="0"; });
 document.querySelector("#insights-empty-toggle").addEventListener("click",()=>{const populated=document.querySelector("#insights-populated");const empty=document.querySelector("#insights-empty");populated.hidden=!populated.hidden;empty.hidden=!empty.hidden;empty.classList.toggle("visible",!empty.hidden);});
}

function initDesktopSearch(){document.querySelectorAll("[data-desktop-search]").forEach(input=>input.addEventListener("keydown",e=>{if(e.key==="Enter"&&input.value.trim())location.href=`search.html?q=${encodeURIComponent(input.value.trim())}`;}));}

initSubjects();initSubject();initMockReview();initAsk();initSearch();initCalendar();initInsights();initDesktopSearch();
