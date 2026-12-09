import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

export default function Root({ children }: PropsWithChildren) {
  const { headNodes, bodyNodes, htmlAttributes, bodyAttributes } = useServerDocumentContext();

  return (
    <html lang="es" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content="#0C0D0B" />
        <meta name="color-scheme" content="dark" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="Nutra" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black" />
        <link rel="manifest" href="/Nutra/manifest.webmanifest" />
        <link rel="apple-touch-icon" sizes="180x180" href="/Nutra/icons/apple-touch-icon.png" />
        <style>{`
          :root, html, body, #root, #expo-root {
            width: 100%;
            min-height: 100%;
            margin: 0;
            background: #0C0D0B;
          }
          html, body { height: 100%; width: 100%; max-width: 100%; overflow-x: clip !important; overscroll-behavior-x: none; touch-action: pan-y; }
          body { overflow-x: hidden; }
          /* Evita que Safari en iPhone amplíe la página al enfocar campos de texto. */
          html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
          input, textarea, select, [contenteditable="true"], [role="textbox"] { font-size: 16px !important; }
          input:focus, textarea:focus, select:focus, [contenteditable="true"]:focus, [role="textbox"]:focus { font-size: 16px !important; }
          @media screen and (max-width: 767px) {
            input, textarea, select, [contenteditable="true"], [role="textbox"] { font-size: 16px !important; }
          }
          #root, #expo-root { width: 100%; max-width: 100vw; overflow-x: clip; }
          *, *::before, *::after { touch-action: pan-y !important; overscroll-behavior-x: none !important; }
          * { scrollbar-width: none; -ms-overflow-style: none; }
          *::-webkit-scrollbar { display: none; width: 0; height: 0; }
          @supports (height: 100dvh) {
            :root, html, body, #root, #expo-root { min-height: 100dvh; }
          }
        `}</style>
        <ScrollViewStyleReset />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
