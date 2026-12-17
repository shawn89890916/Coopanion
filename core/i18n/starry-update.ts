import type { Language } from 'cortico/core/language.ts';

const translations: Record<Language, [string, string, string, string, string]> = {
  zh: ['自动下载更新', '下载后，打开安装包并将星星小狼拖入「应用程序」替换旧版', '在访达中显示', '重启更新', '新版未能启动，已恢复可用版本。你可以继续使用，或手动更新'],
  'zh-Hant': ['自動下載更新', '下載後，打開安裝包並將星星小狼拖至「應用程式」取代舊版', '在 Finder 中顯示', '重新啟動更新', '新版無法啟動，已回到可用版本。你可以繼續使用或手動更新'],
  en: ['Download updates automatically', 'Open the downloaded disk image and drag Starry Wolf to Applications to replace the old version', 'Show in Finder', 'Restart and update', 'The new version did not start. You can keep using this version or update manually'],
  ja: ['更新を自動ダウンロード', 'ダウンロードしたディスクイメージを開き、Starry Wolf を「アプリケーション」にドラッグして置き換えます', 'Finder で表示', '再起動して更新', '新しいバージョンが起動できませんでした。このまま使うか手動で更新してください'],
  ko: ['업데이트 자동 다운로드', '다운로드한 디스크 이미지를 열고 Starry Wolf를 응용 프로그램으로 드래그하여 이전 버전을 교체하세요', 'Finder에서 보기', '다시 시작하고 업데이트', '새 버전을 시작하지 못했어요. 현재 버전을 계속 쓰거나 직접 업데이트하세요'],
  de: ['Updates automatisch laden', 'Öffne das geladene Image und ziehe Starry Wolf zum Ersetzen in „Programme“', 'Im Finder anzeigen', 'Neustart zum Update', 'Die neue Version startet nicht. Verwende diese weiter oder aktualisiere manuell'],
  fr: ['Télécharger les mises à jour automatiquement', 'Ouvrez le disque téléchargé et faites glisser Starry Wolf dans Applications pour remplacer la version précédente', 'Afficher dans le Finder', 'Redémarrer et mettre à jour', 'La nouvelle version ne démarre pas. Continuez avec celle-ci ou mettez à jour manuellement'],
  'es-419': ['Descargar actualizaciones automáticamente', 'Abre la imagen de disco descargada y arrastra Starry Wolf a Aplicaciones para reemplazar la versión anterior', 'Mostrar en Finder', 'Reiniciar y actualizar', 'La nueva versión no se inició. Sigue usando esta o actualiza manualmente'],
  'pt-BR': ['Baixar atualizações automaticamente', 'Abra a imagem de disco baixada e arraste o Starry Wolf para Aplicativos para substituir a versão anterior', 'Mostrar no Finder', 'Reiniciar e atualizar', 'A nova versão não iniciou. Continue com esta ou atualize manualmente'],
  it: ['Scarica gli aggiornamenti automaticamente', 'Apri l’immagine disco scaricata e trascina Starry Wolf in Applicazioni per sostituire la versione precedente', 'Mostra nel Finder', 'Riavvia e aggiorna', 'La nuova versione non è partita. Continua con questa o aggiorna manualmente'],
  ru: ['Автоматически загружать обновления', 'Откройте загруженный образ диска и перетащите Starry Wolf в «Программы», заменив прежнюю версию', 'Показать в Finder', 'Перезапустить и обновить', 'Новая версия не запустилась. Можно использовать эту или обновить вручную'],
};
export function macUpdate(language: Language) {
  const [title, description, reveal, restart, kept] = translations[language];
  return { title, description, reveal, restart, kept };
}
