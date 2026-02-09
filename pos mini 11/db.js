// db.js
// Initialize Dexie database
const db = new Dexie('SithmiPosDB');

// Define database schema
db.version(1).stores({
    users: '++id, username, password, role', // role: 'admin' or 'rep'
    products: '++id, name, costPrice, wholesalePrice, sellPrice, stock, category',
    sales: '++id, billNo, date, repName, items, totalAmount, discount, returns, month', // items is array of objects
    targets: '++id, month, targetAmount'
});

// Seed initial data if empty
db.on('populate', async () => {
    // Add default admin user
    await db.users.add({
        username: 'admin',
        password: '123', // In a real app, hash this! but for this requirements simple is fine
        role: 'admin'
    });

    // Add default rep user
    await db.users.add({
        username: 'rep1',
        password: '123',
        role: 'rep'
    });

    // Add some sample products
    await db.products.bulkAdd([
        { name: 'Sample Item 1', costPrice: 100, wholesalePrice: 120, sellPrice: 150, stock: 50, category: 'General' },
        { name: 'Sample Item 2', costPrice: 200, wholesalePrice: 240, sellPrice: 300, stock: 30, category: 'General' }
    ]);
});

// Open the database and ensure admin exists
db.open().then(async () => {
    const count = await db.users.count();
    if (count === 0) {
        console.log("Database appears empty. Seeding default users...");
        await db.users.add({ username: 'admin', password: '123', role: 'admin' });
        await db.users.add({ username: 'rep1', password: '123', role: 'rep' });
        await db.products.bulkAdd([
            { name: 'Sample Item 1', costPrice: 100, wholesalePrice: 120, sellPrice: 150, stock: 50, category: 'General' },
            { name: 'Sample Item 2', costPrice: 200, wholesalePrice: 240, sellPrice: 300, stock: 30, category: 'General' }
        ]);
        console.log("Seeding complete.");
    } else {
        // Double check admin exists
        const admin = await db.users.where({ username: 'admin' }).first();
        if (!admin) {
            await db.users.add({ username: 'admin', password: '123', role: 'admin' });
        }
    }
}).catch(function (err) {
    console.error('Failed to open db: ' + (err.stack || err));
});
