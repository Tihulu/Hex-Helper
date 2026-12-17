// SPDX-License-Identifier: AGPL-3.0-only
// A bundled example makes the HTML and PPTX renderers testable without an account.
function explorationExample(){
 const lang=language==="tr"?"tr":"en";
 const t=(en,tu)=>lang==="tr"?tu:en;
 const title=t("Where does caption delay come from?","Altyazı gecikmesi nereden geliyor?");
 const summary=t("Explore an illustrative caption pipeline. Compare the time spent on each stage and see which change makes the biggest difference.","Örnek bir altyazı akışında her aşamaya ne kadar zaman ayrıldığını karşılaştır ve hangi değişikliğin en büyük farkı yarattığını gör.");
 const steps=[
  [t("Capture","Ses alma"),t("Collect a short interval of speech.","Kısa bir konuşma kesiti alınır."),400],
  [t("Recognize","Deşifre"),t("Turn speech into text with a local model.","Yerel model konuşmayı metne dönüştürür."),280],
  [t("Translate","Çeviri"),t("Generate the target language text.","Hedef dilde metin oluşturulur."),180],
  [t("Display","Gösterim"),t("Send the translated line to the screen.","Çevrilen satır ekrana iletilir."),40]
 ];
 const stages=steps.map(([label,detail,value])=>({label,detail,value}));
 let clock=0;
 const running=stages.map(s=>({...s,value:clock+=s.value}));
 const body=t("This simplified example assumes four consecutive steps. Real systems may run several of them at the same time.","Bu basitleştirilmiş örnekte dört adım sırayla uygulanıyor. Gerçek sistemlerde bazı adımlar eşzamanlı çalışabilir.");
 const comparison=t("Collecting audio takes 400 ms here, 120 ms longer than recognition. Change the reference to compare another pair.","Örnekte ses alma 400 ms sürüyor, deşifreden 120 ms daha uzun. Diğer adımları karşılaştırmak için referansı değiştir.");
 const total=t("The line appears after 900 ms. Shortening capture by 100 ms would bring that to 800 ms if the other steps stayed unchanged.","Altyazı 900 ms sonra görünüyor. Diğer süreler değişmezse ses alma süresinin 100 ms kısalmasıyla toplam 800 ms olur.");
 const sources=[body,stages.map(s=>s.label+" "+s.value+" ms").join(", "),comparison,total];
 const sections=[
 {title:t("Follow a spoken sentence","Bir cümleyi adım adım izle"),body,points:[t("Audio becomes text before translation.","Çeviriden önce ses metne dönüşür."),t("The final line appears on screen.","Son satır ekranda görünür.")],refs:[1],notes:body,visual:{kind:"process",title:t("From sound to subtitle","Sesten altyazıya"),items:stages,illustrative:true}},
 {title:t("Compare the four stages","Dört aşamayı karşılaştır"),body:comparison,points:[t("Capture takes the most time.","En uzun aşama ses alma."),t("Display takes only 40 ms.","Gösterim yalnızca 40 ms sürüyor.")],refs:[2,3],notes:comparison,visual:{kind:"bar",title:t("Time per stage","Aşama başına süre"),unit:"ms",items:stages,illustrative:true}},
 {title:t("Track the accumulated delay","Toplam gecikmeyi izle"),body:total,points:[t("The four stages add up to 900 ms.","Dört aşamanın toplamı 900 ms."),t("The savings depend on which steps run in parallel.","Kazanç, hangi adımların paralel çalıştığına bağlıdır.")],refs:[2,4],notes:total,question:t("What if translation took half as long?","Çeviri yarı süreye inse ne olur?"),answer:t("The total would fall by 90 ms to 810 ms in this sequential example.","Bu sıralı örnekte toplam süre 90 ms kısalarak 810 ms olur."),visual:{kind:"line",title:t("Elapsed time after each stage","Her aşamanın sonunda geçen süre"),unit:"ms",items:running,illustrative:true}}];
 const scenarios=[
  [t("Original","Başlangıç"),t("All four stages take 900 ms in total.","Dört adım toplam 900 ms sürüyor.")],
  [t("Faster capture","Hızlı ses alma"),t("Capture falls to 300 ms. Total delay is 800 ms.","Ses alma 300 ms sürerse toplam gecikme 800 ms olur.")],
  [t("Faster translation","Hızlı çeviri"),t("Translation falls to 90 ms. Total delay is 810 ms.","Çeviri 90 ms sürerse toplam gecikme 810 ms olur.")]
 ].map(([label,detail])=>({label,detail}));
 const takeaway=t("In this example, quicker capture saves 10 ms more than halving translation time.","Bu örnekte ses almayı hızlandırmak, çeviriyi yarı süreye indirmeye göre 10 ms daha kazandırıyor.");
 sources.push(takeaway);
 sections.push({title:t("Which change saves more time?","Hangi değişiklik daha çok zaman kazandırır?"),body:takeaway,points:[takeaway],refs:[4,5],notes:total,
  visual:{kind:"comparison",title:t("Test two improvements","İki iyileştirmeyi karşılaştır"),items:scenarios,illustrative:true},
  question:t("How long would both improvements take together?","İki iyileştirmeyi birlikte uygularsak toplam süre kaç olur?"),answer:t("710 ms, provided every step still runs in sequence.","Aşamalar sırayla uygulanıyorsa 710 ms.")});
 const checks=[
  [t("Timing","Zamanlama"),t("Check when the first audio sample arrives.","İlk ses örneğinin ne zaman geldiğini ölç.")],
  [t("Recognition","Deşifre"),t("Check whether shorter chunks change word accuracy.","Kısa kesitlerin kelime doğruluğuna etkisini incele.")],
  [t("Readability","Okunabilirlik"),t("Check whether the viewer can finish reading each line.","İzleyicinin satırı okumaya zamanı yetiyor mu, denetle.")],
 ].map(([label,detail])=>({label,detail}));
 const test=t("Compare the same recording before and after each change. Keep the hardware and language constant.","Her değişiklikten önce ve sonra aynı kaydı karşılaştır. Donanımı ve dili sabit tut.");
 sources.push(test);
 sections.push({title:t("How to test it","Sonucu nasıl sınarsın?"),body:test,points:[test],refs:[6],notes:test,
  visual:{kind:"concept",title:t("Three checks","Üç kontrol"),items:checks,illustrative:true}});
 return {title,summary,lang,web:[],actions:[],sources,sections}
}
async function openExplorationExample(){
 if(maker.busy||maker.researchBusy)return;
 if((maker.draft||val("docSource").trim())&&!confirm(tr("Open the illustrative example and replace the current studio content?","Örnek çalışmayı açıp stüdyodaki mevcut içeriği değiştirmek istiyor musun?")))return;
 const demo=await api("draft",{draft:explorationExample()});
 if(maker.busy||!$("creator").open)return;
 resetReview();maker.theme="ink";maker.previous=maker.draft;maker.draft=demo;maker.files=[];maker.page=0;maker.researchReceipt=[];maker.reviewIds=[];maker.designReceipt="";maker.raw="";
 maker.output=maker.intent="web";$("makeIntent").value="web";$("makeLang").value=demo.lang;
 $("instructions").value="";$("enhanceWeb").checked=$("enhanceVisuals").checked=true;
 resetResearch([],true);replaceSource(demo.sources.join("\n"),demo.title);showPanel("web");syncResearch();
 makeStatus(tr("Illustrative data. Open Slides or save a standalone interactive site.","Temsili veriler. Sunum sekmesine geçebilir veya bağımsız interaktif siteyi kaydedebilirsin."))
}
