import {useEffect} from "react";
import {useLocation} from "wouter";

/** Isolated drawer entry, following the existing administrative entry pattern.
 *  It does not replace the Home, its notification controls or its theme. */
export default function DaysOffEntry(){
  const [,navigate]=useLocation();
  useEffect(()=>{
    const inject=()=>{
      const drawer=document.querySelector<HTMLElement>(".nrd-drawer");
      if(!drawer||drawer.querySelector("[data-nrd-days-off-entry]"))return;
      const settings=Array.from(drawer.querySelectorAll<HTMLButtonElement>(".nrd-drawer-link"))
        .find(button=>button.textContent?.trim()==="Configurações");
      if(!settings)return;
      const button=document.createElement("button");
      button.type="button";button.className="nrd-drawer-link";
      button.dataset.nrdDaysOffEntry="true";button.textContent="Minhas Folgas";
      button.onclick=()=>{drawer.querySelector<HTMLButtonElement>('[aria-label="Fechar menu"]')?.click();navigate("/minhas-folgas");};
      settings.parentElement?.insertBefore(button,settings);
    };
    inject();
    const observer=new MutationObserver(inject);
    observer.observe(document.body,{childList:true,subtree:true});
    return ()=>{observer.disconnect();document.querySelectorAll("[data-nrd-days-off-entry]").forEach(node=>node.remove());};
  },[navigate]);
  return null;
}
