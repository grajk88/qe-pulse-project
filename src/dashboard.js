const $ = id => document.getElementById(id);
let allExecutions = [];
let trendChart, outcomeChart;

const fmt = n => Number(n || 0).toLocaleString();
const dateFmt = value => value ? new Date(value).toLocaleString() : "—";
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

function filtered() {
  const repo = $("repoFilter").value, branch = $("branchFilter").value, status = $("statusFilter").value;
  const from = $("fromDate").value ? new Date(`${$("fromDate").value}T00:00:00`) : null;
  const to = $("toDate").value ? new Date(`${$("toDate").value}T23:59:59`) : null;
  return allExecutions.filter(e => {
    const d = new Date(e.startedAt);
    return (!repo || e.repositoryId === repo) && (!branch || e.branch === branch) &&
      (!from || d >= from) && (!to || d <= to) &&
      (!status || e.tests.some(t => t.status === status));
  });
}
function render() {
  const executions = filtered();
  const tests = executions.flatMap(e => e.tests.map(t => ({...t, repositoryName:e.repositoryName})));
  const count = key => tests.filter(t => t.status === key).length;
  const passed=count("passed"), failed=count("failed"), skipped=count("skipped"), timedOut=count("timedOut");
  const total=tests.length, flaky=tests.filter(t=>t.status==="passed"&&t.retries>0).length;
  const rate=total ? (passed/total*100).toFixed(1) : "0.0";
  const flakyRate=total ? (flaky/total*100).toFixed(1) : "0.0";
  $("metrics").innerHTML = [
    ["Executions",fmt(executions.length),"#1769aa"],["Total tests",fmt(total),"#1769aa"],
    ["Passed",fmt(passed),"#16805d"],["Failed",fmt(failed),"#d63d55"],["Pass rate",`${rate}%`,"#1769aa"],
    ["Flaky test %",`${flakyRate}%`,"#d97706"]
  ].map(([label,value,color])=>`<div class="metric"><small>${label}</small><strong style="color:${color}">${value}</strong></div>`).join("");
  $("executionCount").textContent = `${executions.length} executions`;
  $("executionRows").innerHTML = executions.map(e=>`<tr><td>${escapeHtml(e.repositoryName)}</td><td>${escapeHtml(e.provider)}</td><td>${escapeHtml(e.branch)}</td><td>${e.runUrl?`<a href="${escapeHtml(e.runUrl)}" target="_blank" rel="noreferrer">${escapeHtml(e.runId)}</a>`:escapeHtml(e.runId)}</td><td>${dateFmt(e.startedAt)}</td><td>${fmt(e.stats.total)}</td><td class="good">${fmt(e.stats.passed)}</td><td class="bad">${fmt(e.stats.failed)}</td><td>${fmt(e.stats.skipped)}</td><td>${e.stats.passRate}%</td></tr>`).join("") || `<tr><td colspan="10">No executions match the selected filters.</td></tr>`;
  const failures = executions.flatMap(e=>e.tests.filter(t=>["failed","timedOut","interrupted"].includes(t.status)).map(t=>({...t,repositoryName:e.repositoryName})));
  $("failedCount").textContent = `${failures.length} failed / timed out / interrupted`;
  $("failedRows").innerHTML = failures.map(t=>`<tr><td>${escapeHtml(t.repositoryName)}</td><td>${escapeHtml(t.title)}</td><td>${escapeHtml(t.file)}${t.line?":"+t.line:""}</td><td><span class="pill failed">${escapeHtml(t.status)}</span></td><td class="error">${escapeHtml(t.error || "No error details")}</td></tr>`).join("") || `<tr><td colspan="5">No failed tests in the selected executions.</td></tr>`;
  const byDay = {};
  [...executions].reverse().forEach(e=>{const day=e.startedAt.slice(0,10);byDay[day]=(byDay[day]||0)+e.stats.total;});
  if(trendChart) trendChart.destroy();
  if(outcomeChart) outcomeChart.destroy();
  if(window.Chart){
    trendChart=new Chart($("trendChart"),{type:"line",data:{labels:Object.keys(byDay),datasets:[{label:"Tests executed",data:Object.values(byDay),borderColor:"#1769aa",backgroundColor:"#1769aa22",fill:true,tension:.3} ]},options:{responsive:true,plugins:{legend:{labels:{color:"#55718e"}}},scales:{x:{ticks:{color:"#60758b"},grid:{color:"#dfe8f2"}},y:{ticks:{color:"#60758b"},grid:{color:"#dfe8f2"}}}}});
    outcomeChart=new Chart($("outcomeChart"),{type:"doughnut",data:{labels:["Passed","Failed","Skipped","Timed out"],datasets:[{data:[passed,failed,skipped,timedOut],backgroundColor:["#35c99a","#f06d78","#e5b95c","#9b83e8"],borderWidth:0}]},options:{plugins:{legend:{position:"bottom",labels:{color:"#55718e"}}}}});
  }
}
function populateFilters() {
  const repos=[...new Map(allExecutions.map(e=>[e.repositoryId,e.repositoryName])).entries()];
  const branches=[...new Set(allExecutions.map(e=>e.branch))].sort();
  $("repoFilter").innerHTML='<option value="">All repositories</option>'+repos.map(([id,name])=>`<option value="${escapeHtml(id)}">${escapeHtml(name)}</option>`).join("");
  $("branchFilter").innerHTML='<option value="">All branches</option>'+branches.map(b=>`<option>${escapeHtml(b)}</option>`).join("");
}
["repoFilter","branchFilter","statusFilter","fromDate","toDate"].forEach(id=>$(id).addEventListener("change",render));
$("reset").addEventListener("click",()=>{["repoFilter","branchFilter","statusFilter","fromDate","toDate"].forEach(id=>$(id).value="");render();});
async function loadResults() {
  try {
    const response=await fetch("./data/results.json");
    if(!response.ok) throw new Error("No results dataset found yet. Run the collector workflow first.");
    const data=await response.json();
    allExecutions=data.executions||[];
    $("updated").textContent=`Updated ${dateFmt(data.generatedAt)}`;
    populateFilters();render();
  } catch(error) {
    $("updated").textContent=error.message;
    $("metrics").innerHTML='<div class="metric"><small>Dashboard status</small><strong>Awaiting results</strong></div>';
  }
}

loadResults();
