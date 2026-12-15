export default defineNuxtConfig({
  compatibilityDate: '2026-01-01',
  devtools: { enabled: false },

  // Solo servidor: estas claves nunca llegan al navegador.
  // Se llenan desde .env con el prefijo NUXT_ (ver .env.example).
  runtimeConfig: {
    youtubeApiKey: '',
    supabaseUrl: '',
    supabaseSecretKey: '',
    appPassword: '',
    // Login con Google (proyecto ac-outliers de Google Cloud). Sin ellas, solo se entra con la contraseña.
    googleClientId: '',
    // Comentarios (versión de prueba): borradores con Gemini (o Anthropic si solo está esa clave)
    // y los correos que la pueden usar además del dueño (separados por comas).
    geminiApiKey: '',
    geminiModel: 'gemini-flash-lite-latest',
    anthropicApiKey: '',
    anthropicModel: 'claude-haiku-5-5',
    commentsBetaEmails: '',
    googleClientSecret: '',
    // Quien entra con este correo de Google es el dueño: ve los datos de la contraseña y la extensión.
    ownerEmail: 'alejoxcode@gmail.com',
  },

  css: ['~/assets/main.css'],

  app: {
    head: {
      title: 'AC Outliers',
      htmlAttrs: { lang: 'es' },
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { name: 'description', content: 'Videos de YouTube que rindieron muy por encima de lo normal en su canal.' },
        { name: 'theme-color', content: '#0e0e0f' },
        { property: 'og:type', content: 'website' },
        { property: 'og:site_name', content: 'AC Outliers' },
        { property: 'og:title', content: 'AC Outliers: encuentra los videos que rinden varias veces lo normal' },
        { property: 'og:description', content: 'El score de outliers para YouTube, en la web y en tu navegador.' },
        { property: 'og:url', content: 'https://acoutliers.alejoxcode.com/' },
        { property: 'og:image', content: 'https://acoutliers.alejoxcode.com/images/social/og-image.jpg' },
        { property: 'og:image:width', content: '1200' },
        { property: 'og:image:height', content: '630' },
        { name: 'twitter:card', content: 'summary_large_image' },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32.png' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        {
          rel: 'stylesheet',
          href: 'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wdth,wght@12..96,75..100,400..700&family=Geist:wght@400;500;600&display=swap',
        },
      ],
    },
  },
})
