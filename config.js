// =====================================================================
//  Configuração do app. Troque os dois valores COLE_AQUI pelos do seu
//  projeto no Supabase: Project Settings > API (ou "Connect" > App Frameworks).
//  A "anon key" / "publishable key" é pública por natureza: pode ficar aqui.
//  NUNCA coloque aqui a "service_role" / "secret key".
// =====================================================================
window.M_CONFIG = {
  supabaseUrl: 'https://awsvceqysbztbtpkulce.supabase.co',
  supabaseAnonKey: 'sb_publishable_i5CYrNDcSapdX82MTJTHOg_oFy7XKL1',
  appName: 'M',
  // Mude para true depois de ligar o Google em Authentication > Sign In / Providers.
  googleLogin: false,
  // Limite por arquivo (o mesmo valor está no schema.sql, nos "buckets").
  maxFileMb: 20,
  verifyEmail: 'verificacao@seudominio.com',
  faculties: ['UNA', 'UNINORTE', 'UPAP', 'UNIDA', 'U. Sudamericana', 'U. del Pacífico', 'UCP', 'UNAE', 'UPE', 'UMAX', 'Outra'],
};
