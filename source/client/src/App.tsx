/** NRD Lojas PWA: experiência mobile alinhada ao aplicativo Android. */
import { lazy, Suspense } from "react";
import ManagementPanelEntry from "@/components/ManagementPanelEntry";
import DaysOffEntry from "@/components/DaysOffEntry";
import { PwaProvider, retryPublicSettings, usePwaVisibility } from "@/contexts/PwaContext";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Link, Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/Home";

const ProductConsultation = lazy(() => import("@/pages/ProductConsultation"));
const MyDaysOff = lazy(() => import("@/pages/MyDaysOff"));

function ConsultationRoute() {
  const { priceConsultation, priceKnown } = usePwaVisibility();
  if (priceConsultation) return <ProductConsultation />;
  return <main className="nrd-route-status">
    <h1>Consultar Preços</h1>
    <p role="status">{priceKnown ? "A consulta está desativada no Painel Mestre." : "Ainda não conseguimos confirmar se a consulta está disponível. Verifique a conexão e tente novamente."}</p>
    {!priceKnown && <button type="button" onClick={retryPublicSettings}>Tentar novamente</button>}
    <Link href="/">Voltar ao início</Link>
  </main>;
}

function Router() {
  return (
    <Switch>
      <Route path={"/"} component={Home} />
      <Route path={"/consultar-produtos"} component={ConsultationRoute} />
      <Route path={"/minhas-folgas"} component={MyDaysOff} />
      <Route path={"/404"} component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <PwaProvider><ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster />
          <ManagementPanelEntry />
          <DaysOffEntry />
          <Suspense fallback={<div className="nrd-status">Carregando...</div>}>
            <Router />
          </Suspense>
        </TooltipProvider>
      </ThemeProvider></PwaProvider>
    </ErrorBoundary>
  );
}

export default App;
