/* Xingguang layered 3D-render character: breathing/blink/speaking/wave, no WebGL needed. */
(function(){'use strict';var stage=null,ready=false,running=false,state='idle',waveT=null;
function init(el){stage=document.getElementById('stage');ready=!!stage;return ready;}
window.Xingguang3D={init:init,start:function(){running=true;},stop:function(){running=false;},
setState:function(s){state=s||'idle';if(stage)stage.dataset.state=state;},
setEmotion:function(e){if(stage)stage.dataset.emotion=e||'idle';},
wave:function(){if(!stage)return;stage.classList.remove('waving');void stage.offsetWidth;stage.classList.add('waving');clearTimeout(waveT);waveT=setTimeout(function(){stage.classList.remove('waving');},2800);},
nod:function(){if(stage){stage.classList.add('nodding');setTimeout(function(){stage.classList.remove('nodding');},1200);}},
setRotation:function(y,x){var f=document.getElementById('figure');if(f)f.style.setProperty('--ry',(y*28)+'deg');},
getRotation:function(){return{y:0,x:0};},isReady:function(){return ready;}};})();
