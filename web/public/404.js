/* 404 页随机吐槽 — 纯彩蛋，随机挑一句填进 #quip。
   独立外部脚本（index.html 的 CSP 禁止内联脚本，同源脚本不受限）。 */
(function () {
  var QUIPS = [
    '程序员最熟悉的两个数字：一个是 200，另一个就是 404。',
    '别急，Google 上一秒也没找到这个页面。',
    '这不是 bug，是它真的不存在。',
    '地址可能少打了一个字母，也可能多了个斜杠。',
    '镜像站很大，但恰好没有你要的这个页面。',
    '有可能是这个软件下架了，也可能你把包名当成了网址。',
    '404 页面也想被找到，可惜它生来就是「找不到」。',
  ];
  var el = document.getElementById('quip');
  if (el) el.textContent = QUIPS[Math.floor(Math.random() * QUIPS.length)];
})();