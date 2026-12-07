const btnRu = document.getElementById('btnRu');
const btnEn = document.getElementById('btnEn');
const contentRu = document.getElementById('contentRu');
const contentEn = document.getElementById('contentEn');

function setHelpLang(lang) {
  const isRu = lang === 'ru';
  contentRu.style.display = isRu ? 'block' : 'none';
  contentEn.style.display = isRu ? 'none' : 'block';
  btnRu.classList.toggle('active', isRu);
  btnEn.classList.toggle('active', !isRu);
}

btnRu.addEventListener('click', () => setHelpLang('ru'));
btnEn.addEventListener('click', () => setHelpLang('en'));

chrome.storage.local.get({ lang: 'en' }, (cfg) => {
  setHelpLang(cfg.lang === 'ru' ? 'ru' : 'en');
});
