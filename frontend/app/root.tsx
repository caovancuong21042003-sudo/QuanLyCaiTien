import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";

import type { Route } from "./+types/root";
import "./app.css";
import { CssBaseline, ThemeProvider } from "@mui/material";
import { appTheme } from "./app-theme";
import { KkvProvider } from "./context/kkv-context";
import { ToastProvider } from "./context/toast-context";
import { I18nProvider } from "./i18n/i18n-context";
import { translateUi } from "./i18n/ui-translate";

export const links: Route.LinksFunction = () => [
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  {
    rel: "preconnect",
    href: "https://fonts.gstatic.com",
    crossOrigin: "anonymous",
  },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&display=swap",
  },
];

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return (
    <ThemeProvider theme={appTheme}>
      <CssBaseline />
      <I18nProvider>
        <ToastProvider>
          <KkvProvider>
            <Outlet />
          </KkvProvider>
        </ToastProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = translateUi("Đã xảy ra lỗi");
  let details = translateUi("Hệ thống gặp lỗi ngoài dự kiến.");
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "404" : translateUi("Lỗi");
    details =
      error.status === 404
        ? translateUi("Không tìm thấy trang được yêu cầu.")
        : translateUi(`Yêu cầu không thể hoàn tất (mã ${error.status}).`);
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  return (
    <main style={{ padding: 32, fontFamily: "Inter, sans-serif" }}>
      <h1>{message}</h1>
      <p>{details}</p>
      {stack && (
        <pre className="w-full p-4 overflow-x-auto">
          <code>{stack}</code>
        </pre>
      )}
    </main>
  );
}
