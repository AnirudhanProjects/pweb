export default function PersonPage({ role, token }: { role: 'card' | 'care'; token: string }) {
  return <p>{role + token.length}</p>;
}
