const MASTER = "mestre@nrdlojas.com";
export function registeredEmail(email?: string | null): boolean {
  return !!email && (email===MASTER || email==="admin@nrdlojas.com" || email.endsWith("@usuarios.nrdlojas.com"));
}
export function walletPath(email: string, action: "status" | "add" | "sync-saved") {
  if (!registeredEmail(email)) throw Error("Entre com sua conta NRD.");
  return (email===MASTER ? "nrd-wallet-days-off" : "nrd-wallet-days-off-users") + "?action=" + action;
}
export function loginEmail(login: string) {
  const name=login.trim().toLowerCase();
  return name.includes("@") ? name : ["mestre","admin"].includes(name) ? name+"@nrdlojas.com" : name+"@usuarios.nrdlojas.com";
}
export function daysInMonth(month: string) {
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) throw Error("Mês inválido.");
  const [y,m]=month.split("-").map(Number);
  return new Date(Date.UTC(y,m,0)).getUTCDate();
}
export function currentMonth(now=new Date()) {
  return new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Fortaleza",year:"numeric",month:"2-digit"}).format(now);
}
export function validateWalletLink(value:unknown):string {
  if(typeof value!=="string" || value.length>1900 || !/^https:\/\/pay\.google\.com\/gp\/v\/save\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)) throw Error("Não foi possível confirmar o link da Carteira.");
  return value;
}
export function syncMessage(result?:string) {
  return result==="updated" ? "Cartão atualizado no servidor." : result==="current" ? "Cartão já está em dia." : result==="not-enrolled" ? "Se ainda não adicionou o cartão, adicione-o uma única vez." : "Não foi possível confirmar a atualização; a sincronização automática tentará novamente.";
}
