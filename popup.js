const popupEnabledCheckbox = document.getElementById("popupEnabledCheckbox");
const autoSpeakCheckbox = document.getElementById("autoSpeakCheckbox");
const enSelect = document.getElementById("enVoiceSelect");
const jaSelect = document.getElementById("jaVoiceSelect");
const rateRange = document.getElementById("rateRange");
const rateValue = document.getElementById("rateValue");
const saveBtn = document.getElementById("saveBtn");
const testBtn = document.getElementById("testBtn");
const statusEl = document.getElementById("status");

function populateSelect(selectEl, voices, langPrefix, savedVoiceName) {
  selectEl.innerHTML = "";

  const autoOpt = document.createElement("option");
  autoOpt.value = "";
  autoOpt.textContent = "自動選択（おすすめ優先）";
  selectEl.appendChild(autoOpt);

  const filtered = voices.filter(
    (v) => v.lang && v.lang.toLowerCase().startsWith(langPrefix)
  );

  filtered.forEach((v) => {
    const opt = document.createElement("option");
    opt.value = v.name;
    opt.textContent = `${v.name} (${v.lang})`;
    if (v.name === savedVoiceName) {
      opt.selected = true;
    }
    selectEl.appendChild(opt);
  });

  if (savedVoiceName && selectEl.value !== savedVoiceName) {
    selectEl.value = "";
  }
}

function updateRateLabel() {
  const val = Number(rateRange.value).toFixed(2);
  rateValue.textContent = `${val}x`;
}

function init() {
  chrome.storage.local.get(
    { popupEnabled: true, customVoiceEn: "", customVoiceJa: "", speechRate: 0.98, autoSpeak: true },
    (prefs) => {
      popupEnabledCheckbox.checked = prefs.popupEnabled !== false;
      autoSpeakCheckbox.checked = prefs.autoSpeak !== false;

      const rate = Number.isFinite(Number(prefs.speechRate)) ? Number(prefs.speechRate) : 0.98;
      rateRange.value = String(rate);
      updateRateLabel();

      const renderVoices = () => {
        const voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
        populateSelect(enSelect, voices, "en", prefs.customVoiceEn);
        populateSelect(jaSelect, voices, "ja", prefs.customVoiceJa);
      };

      renderVoices();
      if (window.speechSynthesis) {
        window.speechSynthesis.onvoiceschanged = renderVoices;
      }
    }
  );
}

rateRange.addEventListener("input", updateRateLabel);

saveBtn.addEventListener("click", () => {
  const popupEnabled = Boolean(popupEnabledCheckbox.checked);
  const autoSpeak = Boolean(autoSpeakCheckbox.checked);
  const customVoiceEn = enSelect.value;
  const customVoiceJa = jaSelect.value;
  const speechRate = Number(rateRange.value);

  chrome.storage.local.set({ popupEnabled, autoSpeak, customVoiceEn, customVoiceJa, speechRate }, () => {
    statusEl.textContent = "設定を保存しました。";
    setTimeout(() => {
      statusEl.textContent = "";
    }, 2000);
  });
});

testBtn.addEventListener("click", () => {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();

  const voices = window.speechSynthesis.getVoices();
  const chosenEnName = enSelect.value;
  const utter = new SpeechSynthesisUtterance("Hello, this is a voice test.");
  utter.lang = "en-US";
  utter.rate = Number(rateRange.value);

  if (chosenEnName) {
    const matched = voices.find((v) => v.name === chosenEnName);
    if (matched) utter.voice = matched;
  }

  window.speechSynthesis.speak(utter);
});

init();