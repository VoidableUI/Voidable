// The modules scripts/grammars.mjs writes.
declare module '*.grammar.js' {
  const grammar: import('@shikijs/vscode-textmate').IRawGrammar;
  export default grammar;
}
