const ext = oc.extension();

ext.packets.intercept("out", ["StartTyping", "CancelTyping"], (message) => message.block());
