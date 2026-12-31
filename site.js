'use strict';
const one = selector => document.querySelector(selector);
const each = (selector,fn) => document.querySelectorAll(selector).forEach(fn);
const nav=one('#nav'), menu=one('.hamb');
function toggleMenu(open) {
  menu.setAttribute('aria-expanded',String(open));
  nav.classList.toggle('show',open);
}
menu.addEventListener('click',()=>toggleMenu(!nav.classList.contains('show')));
document.addEventListener('click',e=>{if(!menu.contains(e.target))toggleMenu(false)});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&nav.classList.contains('show')){toggleMenu(false);menu.focus()}
});
const screenImg=one('#screen'), modal=one('dialog');
if(modal){
  function showShot(button) {
    each('[data-img]',item=>item.setAttribute('aria-pressed',String(item===button)));
    screenImg.src='./assets/'+button.dataset.img+'.png';
    screenImg.alt=button.dataset.alt;
  }
  each('[data-img]',item=>item.addEventListener('click',()=>showShot(item)));
  each('.phone,.monitor',btn=>btn.addEventListener('click',()=>{
    const photo=btn.querySelector('img');
    one('#full').src=photo.src;one('#full').alt=photo.alt;modal.showModal();
  }));
  modal.addEventListener('click',e=>{
    if(e.target===modal||e.target.closest('.dismiss'))modal.close();
  });
  function chooseKvm(model) {
    each('[data-device]',button=>button.setAttribute('aria-pressed',String(button.dataset.device===model)));
    each('.device',panel=>panel.hidden=panel.id!==model);
  }
  each('[data-device]',button=>button.addEventListener('click',()=>chooseKvm(button.dataset.device)));
  chooseKvm('comet');
  each('details',detail=>detail.addEventListener('toggle',()=>{
    if(detail.open) each('details',other=>{if(other!==detail)other.open=false});
  }));
}
