import 'dotenv/config';
import http from 'node:http';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Client,
  Events,
  GatewayIntentBits,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';
import { readInventory, setQuantity, appendAuditLog, addNewInventoryItem } from './sheets.js';
import { categories, normalizeCategoryName } from './categories.js';
import { getPermissionConfig, setRolePermission, removeRolePermission } from './permissions.js';

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
const activePanels = new Map();
const permissionCache = new Map();

function hasRole(interaction, roleId) {
  return Boolean(roleId && interaction.member?.roles?.cache?.has(roleId));
}

async function getDynamicRoleConfig(interaction) {
  const cacheKey = String(interaction.guildId);
  const cached = permissionCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.config;

  try {
    const config = await getPermissionConfig(interaction.guildId);
    permissionCache.set(cacheKey, { config, expiresAt: Date.now() + 300000 });
    return config;
  } catch (error) {
    console.error('Could not load dynamic role permissions:', error);
    return [];
  }
}

async function isRestrictedRole(interaction) {
  const memberConfigs = (await getDynamicRoleConfig(interaction))
    .filter((config) => hasRole(interaction, config.roleId));
  return memberConfigs.some((config) => config.access === 'restricted');
}

function hasFullAccess(interaction) {
  const roleIds = (process.env.AUTHORIZED_ROLE_IDS || process.env.AUTHORIZED_ROLE_ID || '')
    .split(',').map((value) => value.trim()).filter(Boolean);
  return roleIds.some((roleId) => hasRole(interaction, roleId));
}

async function allowed(interaction) {
  console.log('Inventory permission debug:', {
    userId: interaction.user?.id,
    guildOwnerId: interaction.guild?.ownerId,
    channelId: interaction.channelId,
    hasAdmin: interaction.memberPermissions?.has('Administrator'),
    hasManageRoles: interaction.memberPermissions?.has('ManageRoles'),
  });

  if (interaction.channelId !== process.env.INVENTORY_CHANNEL_ID) {
    return 'This command only works in the configured inventory channel.';
  }
  if (interaction.memberPermissions?.has('Administrator') || interaction.memberPermissions?.has('ManageRoles')) return null;
  if (interaction.guild?.ownerId && String(interaction.guild.ownerId) === String(interaction.user.id)) return null;

  const ownerIds = (process.env.BOT_OWNER_IDS || '424885548914835457')
    .split(',').map((value) => value.trim()).filter(Boolean);
  if (ownerIds.includes(String(interaction.user.id))) return null;

  const configRoleIds = (process.env.CONFIG_ROLE_IDS || process.env.CONFIG_ROLE_ID || '')
    .split(',').map((value) => value.trim()).filter(Boolean);
  if (configRoleIds.some((roleId) => hasRole(interaction, roleId))) return null;

  if (!hasFullAccess(interaction) && !(await isRestrictedRole(interaction))) {
    return 'You do not have permission to modify inventory.';
  }
  return null;
}

async function safeEphemeralReply(interaction, content) {
  if (interaction.replied) {
    await interaction.followUp({ content, ephemeral: true }).catch(() => {});
  } else if (interaction.deferred) {
    await interaction.editReply(content).catch(() => {});
  } else {
    await interaction.reply({ content, ephemeral: true }).catch(() => {});
  }
}

async function inventoryPanel(interaction) {
  const denied = await allowed(interaction);
  if (denied) {
    await safeEphemeralReply(interaction, denied);
    return;
  }

  if (!interaction.deferred && !interaction.replied) {
    if (interaction.isButton()) {
      await interaction.deferUpdate().catch(() => {});
    } else {
      await interaction.deferReply({ flags: 64 }).catch(() => {});
    }
  }

  try {
    const inventory = await readInventory();
    const inventoryCategoriesList = inventoryCategories(inventory);
    const visible = await visibleCategories(interaction, inventoryCategoriesList);
    const categoryOptions = visible.map((category) => ({
      label: category.name,
      description: `${category.names.length} configured items`,
      value: category.id,
    }));

    const categorySelect = new StringSelectMenuBuilder()
      .setCustomId('inventory:category')
      .setPlaceholder('Choose an inventory page')
      .addOptions(categoryOptions);

    const addNew = new ButtonBuilder()
      .setCustomId('inventory:new-item')
      .setLabel('Add new item')
      .setStyle(ButtonStyle.Primary);

    await interaction.editReply({
      content: `Use **/inventory item:** to search all **${inventory.items.length}** items, or choose a named page below.`,
      components: [
        new ActionRowBuilder().addComponents(categorySelect),
        new ActionRowBuilder().addComponents(addNew),
      ],
    });
  } catch (error) {
    console.error(error);
    await interaction.editReply(`Could not read the sheet: ${error.message}`).catch(() => {});
  }
}

client.on(Events.ClientReady, () => console.log(`Logged in as ${client.user.tag}`));

client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isAutocomplete() && interaction.commandName === 'inventory') {
    const denied = await allowed(interaction);
    if (denied) return interaction.respond([]).catch(() => {});

    const query = String(interaction.options.getFocused() ?? '').trim().toLowerCase();
    try {
      const inventory = await readInventory();
      const dynamicConfig = await getDynamicRoleConfig(interaction);
      const memberConfigs = dynamicConfig.filter((config) => hasRole(interaction, config.roleId));
      const liveCategories = inventoryCategories(inventory);
      const blockedCategoryIds = new Set();
      for (const config of memberConfigs) {
        if (config.access === 'blocked') {
          for (const category of liveCategories) blockedCategoryIds.add(category.id);
        }
        for (const categoryId of config.blockedCategoryIds || []) blockedCategoryIds.add(categoryId);
      }

      const matches = [];
      for (const item of inventory.items) {
        const normalizedItem = normalizeCategoryName(item.name);
        const formulaAllowed = !(item.categories || []).some((categoryName) =>
          blockedCategoryIds.has(normalizeCategoryName(categoryName))
        );
        const allowedItem = formulaAllowed && !liveCategories.some((category) =>
          blockedCategoryIds.has(category.id) &&
          category.names.some((name) => normalizeCategoryName(name) === normalizedItem)
        );
        if (allowedItem) {
          if (!query || item.name.toLowerCase().includes(query)) matches.push({
            name: `${item.name} — ${item.quantity}`.slice(0, 100),
            value: `${item.rowNumber}:${item.quantityIndex}`,
          });
        }
        if (matches.length >= 25) break;
      }
      matches.sort((a, b) => {
        const aName = a.name.toLowerCase();
        const bName = b.name.toLowerCase();
        const aStarts = aName.startsWith(query) ? 0 : 1;
        const bStarts = bName.startsWith(query) ? 0 : 1;
        return aStarts - bStarts || aName.localeCompare(bName);
      });
      await interaction.respond(matches).catch(() => {});
    } catch (error) {
      console.error(error);
      await interaction.respond([]).catch(() => {});
    }
    return;
  }

  if (interaction.isChatInputCommand() && interaction.commandName === 'inventory') {
    const denied = await allowed(interaction);
    if (denied) {
      await safeEphemeralReply(interaction, denied);
      return;
    }

    const itemValue = interaction.options.getString('item');
    if (itemValue) {
      await interaction.deferReply({ ephemeral: true });
      try {
        const inventory = await readInventory();
        const [selectedRow, selectedColumn] = itemValue.split(':').map(Number);
        const item = inventory.items.find((entry) =>
          entry.rowNumber === selectedRow && entry.quantityIndex === selectedColumn
        );
        if (!item) throw new Error('That item is no longer in the inventory sheet');
        if (!(await itemVisibleToUser(interaction, item.name))) throw new Error('You do not have permission to view or modify that item');

        const add = new ButtonBuilder()
          .setCustomId(`inventory:add:${item.rowNumber}:${item.quantityIndex}`)
          .setLabel('Add amount')
          .setStyle(ButtonStyle.Success);
        const remove = new ButtonBuilder()
          .setCustomId(`inventory:remove:${item.rowNumber}:${item.quantityIndex}`)
          .setLabel('Remove amount')
          .setStyle(ButtonStyle.Danger);

        const panelMessage = await interaction.editReply({
          content: `**${item.name}** — current stock: **${item.quantity}**`,
          components: [new ActionRowBuilder().addComponents(add, remove)],
        });
        activePanels.set(`${interaction.user.id}:${item.rowNumber}`, {
          messageId: panelMessage.id,
          token: interaction.token,
        });
      } catch (error) {
        await interaction.editReply(`Could not find that item: ${error.message}`).catch(() => {});
      }
      return;
    }

    await inventoryPanel(interaction);
    return;
  }

  if (interaction.isStringSelectMenu() && interaction.customId === 'inventory:category') {
    await interaction.deferUpdate().catch(() => {});
    const denied = await allowed(interaction);
    if (denied) return interaction.editReply({ content: denied, components: [] }).catch(() => {});

    try {
      const inventory = await readInventory();
      const category = (await visibleCategories(interaction, inventoryCategories(inventory)))
        .find((entry) => entry.id === interaction.values[0]);
      if (!category) {
        await interaction.editReply({ content: 'That inventory page could not be found.', components: [] }).catch(() => {});
        return;
      }

      const categoryNames = new Set(category.names.map(normalizeCategoryName));
      const categoryItems = inventory.items
        .filter((item) => categoryNames.has(normalizeCategoryName(item.name)))
        .sort((a, b) => a.name.localeCompare(b.name));

      if (!categoryItems.length) {
        await interaction.editReply({ content: `No matching sheet items were found for **${category.name}**.`, components: [] }).catch(() => {});
        return;
      }

      const pageSize = 25;
      const pageItems = categoryItems.slice(0, pageSize);
      const select = new StringSelectMenuBuilder()
        .setCustomId(`inventory:category-select:${category.id}:0`)
        .setPlaceholder(`${category.name} — ${categoryItems.length} items`)
        .addOptions(pageItems.map((item) => ({
          label: item.name.slice(0, 100),
          description: `Stock: ${item.quantity}`.slice(0, 100),
          value: `${item.rowNumber}:${item.quantityIndex}`,
        })));
      const pageCount = Math.ceil(categoryItems.length / pageSize);
      const previous = new ButtonBuilder()
        .setCustomId(`inventory:category-page:${category.id}:0:prev`)
        .setLabel('Previous')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(true);
      const next = new ButtonBuilder()
        .setCustomId(`inventory:category-page:${category.id}:0:next`)
        .setLabel('Next')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(pageCount <= 1);
      const back = new ButtonBuilder()
        .setCustomId('inventory:category-back')
        .setLabel('All pages')
        .setStyle(ButtonStyle.Secondary);

      await interaction.editReply({
        content: `**${category.name}** — page 1 of ${pageCount}`,
        components: [
          new ActionRowBuilder().addComponents(select),
          new ActionRowBuilder().addComponents(previous, next),
          new ActionRowBuilder().addComponents(back),
        ],
      });
    } catch (error) {
      await interaction.editReply(`Could not open that inventory category: ${error.message}`).catch(() => {});
    }
    return;
  }

  if (interaction.isStringSelectMenu() && interaction.customId.startsWith('inventory:category-select:')) {
    const denied = await allowed(interaction);
    if (denied) return interaction.reply({ content: denied, ephemeral: true });

    await interaction.deferUpdate();
    const [rowText, columnText] = interaction.values[0].split(':');
    const rowNumber = Number(rowText);
    const quantityIndex = Number(columnText);

    try {
      const inventory = await readInventory();
      const item = inventory.items.find((entry) =>
        entry.rowNumber === rowNumber && entry.quantityIndex === quantityIndex
      );
      if (!item) throw new Error('That item is no longer in the inventory sheet');
      if (!(await itemVisibleToUser(interaction, item.name))) throw new Error('You do not have permission to view or modify that item');

      const add = new ButtonBuilder()
        .setCustomId(`inventory:add:${rowNumber}:${quantityIndex}`)
        .setLabel('Add amount')
        .setStyle(ButtonStyle.Success);
      const remove = new ButtonBuilder()
        .setCustomId(`inventory:remove:${rowNumber}:${quantityIndex}`)
        .setLabel('Remove amount')
        .setStyle(ButtonStyle.Danger);

      const panelMessage = await interaction.editReply({
        content: `**${item.name}** — current stock: **${item.quantity}**`,
        components: [new ActionRowBuilder().addComponents(add, remove)],
      });
      activePanels.set(`${interaction.user.id}:${item.rowNumber}`, {
        messageId: panelMessage.id,
        token: interaction.token,
      });
    } catch (error) {
      await interaction.editReply(`Could not select the item: ${error.message}`).catch(() => {});
    }
    return;
  }

  if (interaction.isButton() && interaction.customId.startsWith('inventory:') && interaction.customId !== 'inventory:new-item' && !interaction.customId.startsWith('inventory:page:') && !interaction.customId.startsWith('inventory:category-page:') && interaction.customId !== 'inventory:category-back') {
    const denied = await allowed(interaction);
    if (denied) return interaction.reply({ content: denied, ephemeral: true });

    const [, action, rowText, columnText] = interaction.customId.split(':');
    const rowNumber = Number(rowText);
    const quantityIndex = Number(columnText);

    try {
      const inventory = await readInventory();
      const item = inventory.items.find((entry) =>
        entry.rowNumber === rowNumber && entry.quantityIndex === quantityIndex
      );
      if (!item) throw new Error('That item is no longer in the inventory sheet');
      if (!(await itemVisibleToUser(interaction, item.name))) throw new Error('You do not have permission to view or modify that item');

      const amount = new TextInputBuilder()
        .setCustomId('amount')
        .setLabel(action === 'add' ? 'Amount to add' : 'Amount to remove')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMinLength(1)
        .setMaxLength(12)
        .setPlaceholder('Enter a whole number');

      const modalComponents = [new ActionRowBuilder().addComponents(amount)];

      const modal = new ModalBuilder()
        .setCustomId(`inventory:${action}:modal:${rowNumber}:${item.quantityIndex}`)
        .setTitle(`${action === 'add' ? 'Add to' : 'Remove from'} ${item.name}`.slice(0, 45))
        .addComponents(modalComponents);

      await interaction.showModal(modal);
    } catch (error) {
      await interaction.reply({ content: `Could not open the quantity form: ${error.message}`, ephemeral: true });
    }
  }

  if (interaction.isModalSubmit() && interaction.customId.startsWith('inventory:') && interaction.customId !== 'inventory:new-item:modal') {
    const denied = await allowed(interaction);
    if (denied) return interaction.reply({ content: denied, ephemeral: true });

    const [, action, , rowText, columnText] = interaction.customId.split(':');
    const rowNumber = Number(rowText);
    const quantityIndex = Number(columnText);
    const rawAmount = interaction.fields.getTextInputValue('amount').trim();
    const amount = Number(rawAmount);

    if (!/^\d+$/.test(rawAmount)) {
      await interaction.reply({ content: 'Enter numbers only—letters and symbols are not allowed.', ephemeral: true });
      return;
    }
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      await interaction.reply({ content: 'Enter a positive whole number greater than zero.', ephemeral: true });
      return;
    }
    if (amount > 1_000_000) {
      await interaction.reply({ content: 'That amount is too large. Enter 1,000,000 or less.', ephemeral: true });
      return;
    }

    await interaction.deferReply({ ephemeral: true }).catch((error) => {
      console.error('Could not defer inventory interaction:', error);
      return;
    });
    try {
      const inventory = await readInventory();
      const item = inventory.items.find((entry) => entry.rowNumber === rowNumber && entry.quantityIndex === quantityIndex);
      if (!item) throw new Error('That item is no longer in the inventory sheet');

      const quantity = action === 'add' ? item.quantity + amount : item.quantity - amount;
      if (!Number.isSafeInteger(quantity)) {
        await interaction.editReply('That update would exceed the safe quantity limit.');
        return;
      }
      if (action === 'add' && quantity > 1_000_000_000) {
        await interaction.editReply('That update would make the quantity too large.');
        return;
      }
      if (quantity < 0) {
        await interaction.editReply(`Cannot remove ${amount}; **${item.name}** only has ${item.quantity} in stock.`);
        return;
      }

      const categoryNames = (item.categories || []).join(', ') || 'Uncategorized';
      await setQuantity(rowNumber, item.quantityIndex, quantity);

      await appendAuditLog({
        timestamp: new Date().toISOString(),
        userId: interaction.user.id,
        username: `${interaction.user.username}${interaction.user.discriminator && interaction.user.discriminator !== '0' ? `#${interaction.user.discriminator}` : ''}`,
        action: action === 'add' ? 'ADD' : 'REMOVE',
        item: item.name,
        amount,
        quantityBefore: item.quantity,
        quantityAfter: quantity,
        guildId: interaction.guildId,
        channelId: interaction.channelId,
        message: `${action === 'add' ? 'Added' : 'Removed'} ${amount} ${item.name} — Category: ${categoryNames}`,
        categories: categoryNames,
      });

      await deleteTrackedPanel(interaction, rowNumber);
      await interaction.editReply(`Updated **${item.name}**: ${item.quantity} → **${quantity}**`);
      setTimeout(() => {
        interaction.deleteReply().catch(() => {});
      }, 20000);
    } catch (error) {
      console.error(error);
      await interaction.editReply(`Could not update inventory: ${error.message}`);
    }
  }

  if (interaction.isButton() && interaction.customId === 'inventory:new-item') {
    const denied = await allowed(interaction);
    if (denied) return interaction.reply({ content: denied, ephemeral: true });

    const nameInput = new TextInputBuilder()
      .setCustomId('new_item_name')
      .setLabel('New item name')
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMaxLength(100);
    const quantityInput = new TextInputBuilder()
      .setCustomId('new_item_quantity')
      .setLabel('Starting quantity')
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMaxLength(12)
      .setPlaceholder('Whole number from 0 upward');

    const newItemComponents = [
      new ActionRowBuilder().addComponents(nameInput),
      new ActionRowBuilder().addComponents(quantityInput),
    ];

    const modal = new ModalBuilder()
      .setCustomId('inventory:new-item:modal')
      .setTitle('Add new inventory item')
      .addComponents(newItemComponents);

    await interaction.showModal(modal);
    return;
  }

  if (interaction.isModalSubmit() && interaction.customId === 'inventory:new-item:modal') {
    const denied = await allowed(interaction);
    if (denied) return interaction.reply({ content: denied, ephemeral: true });

    const name = interaction.fields.getTextInputValue('new_item_name').trim();
    const rawQuantity = interaction.fields.getTextInputValue('new_item_quantity').trim();
    const quantity = Number(rawQuantity);

    if (!name || name.length > 100) {
      await interaction.reply({ content: 'Enter a valid item name between 1 and 100 characters.', ephemeral: true });
      return;
    }
    if (!/^\d+$/.test(rawQuantity) || !Number.isSafeInteger(quantity) || quantity < 0 || quantity > 1_000_000_000) {
      await interaction.reply({ content: 'Starting quantity must be a whole number from 0 to 1,000,000,000.', ephemeral: true });
      return;
    }

    await interaction.deferReply({ ephemeral: true });
    try {
      const created = await addNewInventoryItem(name, quantity);
      const categoryNames = (created.categories || []).join(', ') || 'New Things';
      await appendAuditLog({
        timestamp: new Date().toISOString(),
        userId: interaction.user.id,
        username: `${interaction.user.username}${interaction.user.discriminator && interaction.user.discriminator !== '0' ? `#${interaction.user.discriminator}` : ''}`,
        action: 'ADD NEW',
        item: created.name,
        amount: quantity,
        quantityBefore: 0,
        quantityAfter: quantity,
        guildId: interaction.guildId,
        channelId: interaction.channelId,
        message: `Added new item ${created.name} with quantity ${quantity} — Category: ${categoryNames}`,
      });
      await interaction.editReply(`Added **${created.name}** to row ${created.rowNumber} with quantity **${quantity}**.`);
      setTimeout(() => {
        interaction.deleteReply().catch(() => {});
      }, 20000);
    } catch (error) {
      await interaction.editReply(`Could not add the item: ${error.message}`).catch(() => {});
    }
    return;
  }

  if (interaction.isButton() && interaction.customId.startsWith('inventory:page:')) {
    const denied = await allowed(interaction);
    if (denied) return interaction.reply({ content: denied, ephemeral: true });

    await interaction.deferUpdate();
    const [, , direction, pageText] = interaction.customId.split(':');
    const currentPage = Number(pageText);
    const newPage = direction === 'next' ? currentPage + 1 : Math.max(0, currentPage - 1);

    try {
      const inventory = await readInventory();
      const sortedItems = [...inventory.items].sort((a, b) => a.name.localeCompare(b.name));
      const pageSize = 25;
      const pageCount = Math.ceil(sortedItems.length / pageSize);
      const safePage = Math.min(Math.max(0, newPage), pageCount - 1);
      const pageItems = sortedItems.slice(safePage * pageSize, (safePage + 1) * pageSize);

      const options = pageItems.map((item) => ({
        label: item.name.slice(0, 100),
        description: `Stock: ${item.quantity}`.slice(0, 100),
        value: `${item.rowNumber}:${item.quantityIndex}`,
      }));
      const select = new StringSelectMenuBuilder()
        .setCustomId('inventory:select')
        .setPlaceholder(`Items ${safePage * pageSize + 1}-${Math.min((safePage + 1) * pageSize, sortedItems.length)} of ${sortedItems.length}`)
        .addOptions(options);

      const previous = new ButtonBuilder()
        .setCustomId(`inventory:page:prev:${safePage}`)
        .setLabel('Previous')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(safePage === 0);
      const next = new ButtonBuilder()
        .setCustomId(`inventory:page:next:${safePage}`)
        .setLabel('Next')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(safePage >= pageCount - 1);

      await interaction.editReply({
        content: `Use **/inventory item:** and start typing an item name.\nFound **${sortedItems.length}** items across every inventory category.`,
        components: [
          new ActionRowBuilder().addComponents(select),
          new ActionRowBuilder().addComponents(previous, next),
        ],
      });
    } catch (error) {
      await interaction.editReply(`Could not change that inventory page: ${error.message}`).catch(() => {});
    }
    return;
  }

  if (interaction.isButton() && interaction.customId === 'inventory:category-back') {
    await inventoryPanel(interaction);
    return;
  }

  if (interaction.isButton() && interaction.customId.startsWith('inventory:category-page:')) {
    await interaction.deferUpdate().catch(() => {});
    const denied = await allowed(interaction);
    if (denied) return interaction.editReply({ content: denied, components: [] }).catch(() => {});

    const [, , categoryId, pageText, direction] = interaction.customId.split(':');
    const currentPage = Number(pageText);
    const newPage = direction === 'next' ? currentPage + 1 : Math.max(0, currentPage - 1);

    try {
      const inventory = await readInventory();
      const category = (await visibleCategories(interaction, inventoryCategories(inventory)))
        .find((entry) => entry.id === categoryId);
      if (!category) {
        await interaction.editReply({ content: 'That inventory page could not be found.', components: [] }).catch(() => {});
        return;
      }

      const categoryNames = new Set(category.names.map(normalizeCategoryName));
      const categoryItems = inventory.items
        .filter((item) => categoryNames.has(normalizeCategoryName(item.name)))
        .sort((a, b) => a.name.localeCompare(b.name));
      const pageSize = 25;
      const pageCount = Math.max(1, Math.ceil(categoryItems.length / pageSize));
      const safePage = Math.min(Math.max(0, newPage), pageCount - 1);
      const pageItems = categoryItems.slice(safePage * pageSize, (safePage + 1) * pageSize);

      const select = new StringSelectMenuBuilder()
        .setCustomId(`inventory:category-select:${category.id}:${safePage}`)
        .setPlaceholder(`${category.name} — page ${safePage + 1} of ${pageCount}`)
        .addOptions(pageItems.map((item) => ({
          label: item.name.slice(0, 100),
          description: `Stock: ${item.quantity}`.slice(0, 100),
          value: `${item.rowNumber}:${item.quantityIndex}`,
        })));
      const previous = new ButtonBuilder()
        .setCustomId(`inventory:category-page:${category.id}:${safePage}:prev`)
        .setLabel('Previous')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(safePage === 0);
      const next = new ButtonBuilder()
        .setCustomId(`inventory:category-page:${category.id}:${safePage}:next`)
        .setLabel('Next')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(safePage >= pageCount - 1);
      const back = new ButtonBuilder()
        .setCustomId('inventory:category-back')
        .setLabel('All pages')
        .setStyle(ButtonStyle.Secondary);

      await interaction.editReply({
        content: `**${category.name}** — page ${safePage + 1} of ${pageCount}`,
        components: [
          new ActionRowBuilder().addComponents(select),
          new ActionRowBuilder().addComponents(previous, next),
          new ActionRowBuilder().addComponents(back),
        ],
      });
    } catch (error) {
      await interaction.editReply(`Could not change **${category.name}**: ${error.message}`).catch(() => {});
    }
    return;
  }

  if (interaction.isChatInputCommand() && interaction.commandName === 'inventory-config') {
    if (!canConfigureInventory(interaction)) {
      await safeEphemeralReply(interaction, 'You need Administrator/Manage Roles or a full inventory role.');
      return;
    }

    const subcommand = interaction.options.getSubcommand();
    if (subcommand === 'set') {
      const role = interaction.options.getRole('role');
      const access = interaction.options.getString('access');
      const blocked = (interaction.options.getString('blocked_categories') || '')
        .split(',').map((value) => value.trim()).filter(Boolean);

      try {
        await setRolePermission(interaction.guildId, role.id, access, blocked);
        permissionCache.delete(String(interaction.guildId));
        await safeEphemeralReply(interaction, `Updated <@&${role.id}>: access=${access}, blocked=${blocked.join(',') || 'none'}.`);
      } catch (error) {
        await safeEphemeralReply(interaction, `Could not save permission: ${error.message}`);
      }
      return;
    }

    if (subcommand === 'remove') {
      const role = interaction.options.getRole('role');
      const removed = await removeRolePermission(interaction.guildId, role.id);
      permissionCache.delete(String(interaction.guildId));
      await safeEphemeralReply(interaction, removed ? `Removed <@&${role.id}> configuration.` : `No configuration exists for <@&${role.id}>.`);
      return;
    }

    if (subcommand === 'list') {
      try {
        const configs = await getPermissionConfig(interaction.guildId);
        if (!configs.length) {
          await safeEphemeralReply(interaction, 'No server-specific role permissions are configured.');
          return;
        }
        const lines = configs.map((config) =>
          `<@&${config.roleId}> — ${config.access}${config.blockedCategoryIds.length ? `, blocked: ${config.blockedCategoryIds.join(', ')}` : ''}`
        );
        await safeEphemeralReply(interaction, lines.join('\n'));
      } catch (error) {
        await safeEphemeralReply(interaction, `Could not list permissions: ${error.message}`);
      }
      return;
    }
  }
});

process.on('unhandledRejection', (error) => {
  console.error('Unhandled Discord/API error:', error?.message || error);
});

client.login(process.env.DISCORD_TOKEN);

async function itemVisibleToUser(interaction, itemName) {
  const inventory = await readInventory();
  const liveCategories = inventoryCategories(inventory);
  const visible = await visibleCategories(interaction, liveCategories);
  const normalized = normalizeCategoryName(itemName);

  const matchingItems = inventory.items.filter((item) => normalizeCategoryName(item.name) === normalized);
  if (matchingItems.some((item) => (item.categories || []).some((categoryName) =>
    visible.some((category) => normalizeCategoryName(category.name) === normalizeCategoryName(categoryName))
  ))) return true;

  return visible.some((category) =>
    category.names.some((name) => normalizeCategoryName(name) === normalized)
  );
}

function canConfigureInventory(interaction) {
  if (interaction.memberPermissions?.has('Administrator')) return true;

  const ownerIds = (process.env.BOT_OWNER_IDS || '424885548914835457')
    .split(',').map((value) => value.trim()).filter(Boolean);
  if (ownerIds.includes(String(interaction.user.id))) return true;

  const roleIds = (process.env.CONFIG_ROLE_IDS || process.env.CONFIG_ROLE_ID || '')
    .split(',').map((value) => value.trim()).filter(Boolean);

  if (roleIds.length) return roleIds.some((roleId) => hasRole(interaction, roleId));

  return hasFullAccess(interaction);
}

async function visibleCategories(interaction, availableCategories = null) {
  const categoryList = availableCategories || categories;
  const dynamicConfig = await getDynamicRoleConfig(interaction);
  const memberConfigs = dynamicConfig.filter((config) => hasRole(interaction, config.roleId));

  if (memberConfigs.some((config) => config.access === 'full')) return categoryList;

  const blocked = new Set();
  for (const config of memberConfigs) {
    if (config.access === 'blocked') {
      for (const category of categoryList) blocked.add(category.id);
    }
    for (const categoryId of config.blockedCategoryIds || []) blocked.add(categoryId);
  }

  if (!memberConfigs.length) return categoryList;
  return categoryList.filter((category) => !blocked.has(category.id));
}

function inventoryCategories(inventory) {
  const merged = new Map(categories.map((category) => [category.id, {
    id: category.id,
    name: category.name,
    names: [...category.names],
  }]));

  for (const item of inventory?.items || []) {
    for (const categoryName of item.categories || []) {
      const normalizedName = normalizeCategoryName(categoryName);
      if (!normalizedName) continue;
      let existing = [...merged.values()].find((category) =>
        normalizeCategoryName(category.name) === normalizedName
      );
      if (existing) {
        if (!existing.names.some((name) => normalizeCategoryName(name) === normalizeCategoryName(item.name))) {
          existing.names.push(item.name);
        }
      } else {
        const id = normalizedName;
        merged.set(id, { id, name: categoryName, names: [item.name] });
      }
    }
  }

  return [...merged.values()];
}

async function deleteEphemeralReply(interaction) {
  await interaction.deleteReply().catch(() => {});
}

async function deleteTrackedPanel(interaction, rowNumber) {
  const panelKey = `${interaction.user.id}:${rowNumber}`;
  const panel = activePanels.get(panelKey);
  activePanels.delete(panelKey);
  if (panel?.messageId && panel?.token) {
    await interaction.client.rest.delete(
      `/webhooks/${interaction.applicationId}/${panel.token}/messages/${panel.messageId}`
    ).catch(() => {});
  }
}

const healthServer = http.createServer((request, response) => {
  if (request.url === '/health' || request.url === '/') {
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({
      ok: true,
      discordReady: client.isReady(),
      bot: client.user?.tag ?? null,
      uptimeSeconds: Math.floor(process.uptime()),
    }));
    return;
  }

  response.writeHead(404, { 'Content-Type': 'text/plain' });
  response.end('Not found');
});

const port = Number(process.env.PORT || 10000);
healthServer.listen(port, '0.0.0.0', () => {
  console.log(`Health server listening on port ${port}`);
});
