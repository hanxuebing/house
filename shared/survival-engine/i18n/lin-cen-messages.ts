type Reply = readonly [choice: string, response: string];
type Conversation = readonly [opening: string, first: Reply, second: Reply, third: Reply];
type Line = 'opening' | `choice.${0 | 1 | 2}` | `reply.${0 | 1 | 2}`;

export function linCenMessages<Id extends string>(conversations: Record<Id, Conversation>) {
  const messages: Array<[string, string]> = [];
  for (const id in conversations) {
    const [opening, ...replies] = conversations[id];
    messages.push([`linCen.${id}.opening`, opening]);
    replies.forEach(([choice, response], index) => {
      messages.push([`linCen.${id}.choice.${index}`, choice], [`linCen.${id}.reply.${index}`, response]);
    });
  }
  return Object.fromEntries(messages) as Record<`linCen.${Id}.${Line}`, string>;
}
