import { useEffect, useId, useState } from "react";
import "./NotificationSettings.css";
import {
  defaultNotifications,
  notificationDeliveryStatus,
  readNotificationPreferences,
  saveNotificationPreferences,
  type NotificationPreferences,
} from "@/lib/notifications";
export default function NotificationSettings({
  encartesOnly = false,
  trainingOnly = false,
}: {
  encartesOnly?: boolean;
  trainingOnly?: boolean;
}) {
  const [prefs, setPrefs] =
      useState<NotificationPreferences>(defaultNotifications),
    [loaded, setLoaded] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [delivery, setDelivery] = useState("");
  const encarteGroup = useId();
  useEffect(() => {
    let active = true;
    const refresh = () => {
      void notificationDeliveryStatus().then(status => { if (active) setDelivery(status); })
        .catch(() => { if (active) setDelivery("Não foi possível consultar a inscrição neste navegador."); });
    };
    void readNotificationPreferences().then(saved => {
      if (active) { setPrefs(saved); setLoaded(true); }
    }).catch(() => {
      if (active) setMessage("Não foi possível carregar suas preferências. Reabra o NRD e tente novamente.");
    });
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("nrd-notification-registration", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
      window.removeEventListener("nrd-notification-registration", refresh);
    };
  }, []);
  async function save() {
    setBusy(true);
    setMessage("");
    try {
      if (
        ((encartesOnly && prefs.encarteMode !== "OFF") ||
          (trainingOnly && prefs.trainingEnabled)) &&
        !prefs.enabled
      )
        throw Error(
          "Ative primeiro as notificações gerais no sininho da tela inicial do NRD."
        );
      setPrefs(await saveNotificationPreferences(prefs));
      setMessage("Preferências de notificação salvas.");
      setDelivery(await notificationDeliveryStatus());
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const flags: [keyof NotificationPreferences, string][] = [
    ["enabled", "Notificações habilitadas"],
    ["productAdded", "Produto adicionado"],
    ["codeChanged", "Código alterado"],
    ["suggestionFixed", "Sugestão corrigida"],
    ["promotionUpdated", "Promoções atualizadas"],
    ["trainingEnabled", "Novos treinamentos"],
  ];
  return (
    <section className="nrd-notification-settings">
      <h3>
        {encartesOnly
          ? "Notificações de encartes"
          : trainingOnly
            ? "Notificações de treinamento"
            : "Preferências deste dispositivo"}
      </h3>
      {!encartesOnly &&
        flags
          .filter(([key]) => !trainingOnly || key === "trainingEnabled")
          .map(([key, label]) => (
            <label key={key}>
              <span>{label}</span>
              <input
                type="checkbox"
                checked={prefs[key] === true}
                disabled={busy || !loaded}
                onChange={e =>
                  setPrefs(v => ({ ...v, [key]: e.target.checked }))
                }
              />
            </label>
          ))}
      {!trainingOnly && (
        <fieldset>
          <legend>Novos encartes de Natal e região</legend>
          {(
            [
              ["OFF", "Desativadas", "Não receber avisos"],
              ["SIMPLE", "Simples", "Avisar que existe um novo encarte"],
              [
                "DETAILED",
                "Detalhadas",
                "Mostrar o nome completo e a validade",
              ],
            ] as const
          ).map(([mode, label, description]) => (
            <label key={mode}>
              <input
                type="radio"
                name={encarteGroup}
                checked={prefs.encarteMode === mode}
                onChange={() => setPrefs(v => ({ ...v, encarteMode: mode }))}
                disabled={busy || !loaded}
              />
              <span>
                <strong>{label}</strong>
                <small>{description}</small>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <p>
        O navegador precisa permitir as notificações. No iPhone, abra pela Tela
        de Início.
      </p>
      {delivery && <p>{delivery}</p>}
      {message && <p role="status">{message}</p>}
      <button
        className="nrd-promo-primary"
        disabled={busy || !loaded}
        onClick={() => void save()}
      >
        {busy ? "Salvando…" : "Salvar notificações"}
      </button>
    </section>
  );
}
