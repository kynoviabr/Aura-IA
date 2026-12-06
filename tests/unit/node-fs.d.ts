// Só o pedaço do Node que os testes usam (o projeto não instala @types/node).
declare module 'node:fs' {
  export function readFileSync(path: URL, encoding: 'utf8'): string;
}
