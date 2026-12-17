import type { Language } from 'cortico/core/language.ts';

const translations: Record<Language, [string, string, string]> = {
  zh: ['自动下载更新', '下载后，打开安装包并将星星小狼拖入「应用程序」替换旧版', '在访达中显示'],
  'zh-Hant': ['自動下載更新', '下載後，打開安裝包並將星星小狼拖至「應用程式」取代舊版', '在 Finder 中顯示'],
  en: ['Download updates automatically', 'Open the downloaded disk image and drag Starry Wolf to Applications to replace the old version', 'Show in Finder'],
  ja: ['更新を自動ダウンロード', 'ダウンロードしたディスクイメージを開き、Starry Wolf を「アプリケーション」にドラッグして置き換えます', 'Finder で表示'],
  ko: ['업데이트 자동 다운로드', '다운로드한 디스크 이미지를 열고 Starry Wolf를 응용 프로그램으로 드래그하여 이전 버전을 교체하세요', 'Finder에서 보기'],
  de: ['Updates automatisch laden', 'Öffne das geladene Image und ziehe Starry Wolf zum Ersetzen in „Programme“', 'Im Finder anzeigen'],
  fr: ['Télécharger les mises à jour automatiquement', 'Ouvrez le disque téléchargé et faites glisser Starry Wolf dans Applications pour remplacer la version précédente', 'Afficher dans le Finder'],
  'es-419': ['Descargar actualizaciones automáticamente', 'Abre la imagen de disco descargada y arrastra Starry Wolf a Aplicaciones para reemplazar la versión anterior', 'Mostrar en Finder'],
  'pt-BR': ['Baixar atualizações automaticamente', 'Abra a imagem de disco baixada e arraste o Starry Wolf para Aplicativos para substituir a versão anterior', 'Mostrar no Finder'],
  it: ['Scarica gli aggiornamenti automaticamente', 'Apri l’immagine disco scaricata e trascina Starry Wolf in Applicazioni per sostituire la versione precedente', 'Mostra nel Finder'],
  ru: ['Автоматически загружать обновления', 'Откройте загруженный образ диска и перетащите Starry Wolf в «Программы», заменив прежнюю версию', 'Показать в Finder'],
};
export function macUpdate(language: Language) {
  const [title, description, reveal] = translations[language];
  return { title, description, reveal };
}
