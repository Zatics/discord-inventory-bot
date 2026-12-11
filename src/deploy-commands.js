import 'dotenv/config';
import { REST, Routes, SlashCommandBuilder } from 'discord.js';

const command = new SlashCommandBuilder()
  .setName('inventory')
  .setDescription('Look up or open the inventory manager')
  .addStringOption((option) => option
    .setName('item')
    .setDescription('Start typing a material or item name')
    .setRequired(false)
    .setAutocomplete(true));

const configCommand = new SlashCommandBuilder()
  .setName('inventory-config')
  .setDescription('Configure role permissions for this server')
  .setDMPermission(false)
  .addSubcommand((sub) => sub
    .setName('set')
    .setDescription('Set a role access level')
    .addRoleOption((option) => option.setName('role').setDescription('Role to configure').setRequired(true))
    .addStringOption((option) => option
      .setName('access')
      .setDescription('Permission level')
      .setRequired(true)
      .addChoices(
        { name: 'Full access', value: 'full' },
        { name: 'Restricted access', value: 'restricted' },
        { name: 'Blocked/no access', value: 'blocked' },
      ))
    .addStringOption((option) => option.setName('blocked_categories').setDescription('Comma-separated category IDs').setRequired(false)))
  .addSubcommand((sub) => sub
    .setName('remove')
    .setDescription('Remove a role permission')
    .addRoleOption((option) => option.setName('role').setDescription('Role to remove').setRequired(true)))
  .addSubcommand((sub) => sub
    .setName('list')
    .setDescription('List configured role permissions'));

const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);

await rest.put(
  Routes.applicationGuildCommands(process.env.DISCORD_CLIENT_ID, process.env.DISCORD_GUILD_ID),
  { body: [command.toJSON(), configCommand.toJSON()] },
);

console.log('Registered /inventory and /inventory-config.');
