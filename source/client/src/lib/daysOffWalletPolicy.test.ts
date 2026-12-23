import {describe,it,expect} from "vitest";
import {walletPath,registeredEmail,loginEmail,daysInMonth,currentMonth,validateWalletLink,syncMessage} from "./daysOffWalletPolicy";
describe("carteira individual de folgas",()=>{
  it("preserva o endpoint Mestre e usa endpoint distinto para outros usuários",()=>{
    expect(walletPath("mestre@nrdlojas.com","add")).toBe("nrd-wallet-days-off?action=add");
    expect(walletPath("admin@nrdlojas.com","sync-saved")).toBe("nrd-wallet-days-off-users?action=sync-saved");
    expect(walletPath(loginEmail("usuario"),"status")).toBe("nrd-wallet-days-off-users?action=status");
    expect(registeredEmail("guest@example.com")).toBe(false);
    expect(()=>walletPath("guest@example.com","add")).toThrow();
  });
  it("valida meses, ano bissexto e período de Natal",()=>{
    expect(daysInMonth("2028-02")).toBe(29);
    expect(daysInMonth("2027-02")).toBe(28);
    expect(()=>daysInMonth("2026-13")).toThrow();
    expect(currentMonth(new Date("2027-01-01T01:59:59Z"))).toBe("2026-12");
  });
  it("somente aceita links oficiais e não promete atualização no aparelho",()=>{
    expect(validateWalletLink("https://pay.google.com/gp/v/save/test.test.test")).toContain("pay.google.com");
    expect(()=>validateWalletLink("https://pay.google.com.example.com/gp/v/save/a.b.c")).toThrow();
    expect(syncMessage("updated")).toBe("Cartão atualizado no servidor.");
  });
});
