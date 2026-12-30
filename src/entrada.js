// "aviso" es siempre un texto fijo de index.js, nunca algo escrito por el visitante.
export const paginaEntrada = (aviso = "") => `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Entrar en OMNIA</title>
<meta name="theme-color" content="#7a0006">
<meta name="robots" content="noindex">
<link rel="icon" href="/favicon.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<style>
  :root{--granate:#7a0006;--oro:#c79a3b;--tinta:#1d1a1a;--gris:#5f5a5a;--borde:#8d8582;--fondo:#faf7f5;--tarjeta:#fff;--error:#a3000a}
  @media (prefers-color-scheme:dark){:root{--tinta:#f3ecea;--gris:#b9afad;--borde:#8f8280;--fondo:#171212;--tarjeta:#221a19;--error:#ff9c96}}
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;color:var(--tinta);background:var(--fondo);font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}
  header{background:var(--granate);color:#fff;text-align:center;padding:2.5rem 1.25rem 4.5rem}
  img{width:72px;height:72px;border-radius:50%;background:#fff;padding:4px}
  h1{font-family:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;font-size:clamp(2.4rem,7vw,3.4rem);letter-spacing:.18em;margin:.6rem 0 0}
  h1 span{color:var(--oro)}
  form{width:calc(100% - 2.5rem);max-width:380px;margin:-2.5rem auto 0;padding:1.5rem;background:var(--tarjeta);border-radius:18px;box-shadow:0 6px 24px rgba(40,10,10,.14)}
  label{display:block;font-weight:600;margin-bottom:.5rem}
  input,button{width:100%;font:inherit;border-radius:10px;padding:.8rem}
  input{border:1px solid var(--borde);background:transparent;color:inherit}
  button{margin-top:1rem;border:0;background:var(--granate);color:#fff;font-weight:600;cursor:pointer}
  :focus-visible{outline:3px solid var(--oro);outline-offset:2px}
  .aviso{margin:.75rem 0 0;color:var(--error)}
  .nota{margin:1rem 0 0;color:var(--gris);font-size:.88rem}
</style>
</head>
<body>
<header><img src="/logo.png" alt="Parroquia San Sebastián Mártir"><h1>OMNI<span>A</span></h1></header>
<main>
<form method="post" action="/entrar">
  <input type="text" name="usuario" value="omnia" autocomplete="username" hidden>
  <label for="clave">Contraseña</label>
  <input id="clave" name="clave" type="password" autocomplete="current-password" required autofocus${aviso ? ' aria-describedby="aviso"' : ""}>
  ${aviso ? `<p class="aviso" id="aviso" role="alert">${aviso}</p>` : ""}
  <button>Entrar</button>
  <p class="nota">Este dispositivo la recordará 30 días.</p>
</form>
</main>
</body>
</html>`;
