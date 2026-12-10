// Remplaçant de la bibliothèque Supabase pour le contrôle automatique des écrans (outils/controle_ecrans.py), quand le réseau
// la refuse : en mode démo, le site n'utilise que sa base fictive (demo.js) ; ce module répond seulement « rien » à tout le reste.
const vide = { data: null, error: null, count: 0 };
const chaine = () => {
  const p = Promise.resolve(vide);
  return new Proxy(function () {}, {
    get: (_, k) => (k === "then" ? p.then.bind(p) : k === "catch" ? p.catch.bind(p) : k === "finally" ? p.finally.bind(p) : chaine()),
    apply: () => chaine(),
  });
};
export function createClient() {
  return new Proxy({}, {
    get: (_, k) => {
      if (k === "auth") return {
        getSession: async () => ({ data: { session: null }, error: null }), getUser: async () => ({ data: { user: null }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({ error: null }),
      };
      if (k === "channel") return () => ({ on() { return this; }, subscribe() { return this; }, unsubscribe() {} });
      if (k === "removeChannel" || k === "removeAllChannels") return () => {};
      return chaine();
    },
  });
}
export default { createClient };
