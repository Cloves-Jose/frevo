// O frevo sem o pool: cada requisição abre a sua conexão com o backend, como antes da 1.2.0.
export default { reuseConnections: false };
