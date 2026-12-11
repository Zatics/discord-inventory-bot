import 'dotenv/config';
import { Client, GatewayIntentBits } from 'discord.js';

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once('clientReady', async () => {
  const result = [];

  for (const guild of client.guilds.cache.values()) {
    await guild.roles.fetch();
    const channels = await guild.channels.fetch();
    result.push({
      id: guild.id,
      name: guild.name,
      roles: [...guild.roles.cache.values()].map((role) => ({ id: role.id, name: role.name })),
      channels: [...channels.values()].filter((channel) => channel?.name).map((channel) => ({ id: channel.id, name: channel.name, type: channel.type })),
    });
  }

  console.log(JSON.stringify(result, null, 2));
  client.destroy();
});

client.login(process.env.DISCORD_TOKEN);
