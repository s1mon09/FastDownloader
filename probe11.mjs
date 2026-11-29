const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
for(const [name,url] of [['geek','https://geekuninstaller.com/'],['sys','https://learn.microsoft.com/en-us/sysinternals/downloads/sysinternals-suite']]){
 const r=await fetch(url,{headers:{'User-Agent':UA}});const t=await r.text();
 console.log('##',name,r.status,t.length);
 const cands=[...t.matchAll(/\b\d+\.\d{1,3}(?:\.\d{1,3}){0,3}\b/g)].map(m=>m[0]).filter(v=>!/(19|20)\d\d/.test(v));
 console.log([...new Set(cands)].slice(0,20).join(' '));
}
