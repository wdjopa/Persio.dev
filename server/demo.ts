import { insert, mutate, owner, provision } from './model.ts'
import type { SQL } from './storage.ts'

// The demo is a separate, editable database. Import timestamps are relative to its creation.
export async function example(tx: SQL, browser: string) {
  const { id } = await provision(
    tx,
    { name: 'Meal Planner', description: 'Recipes, meal plans and a weekly shopping list.' },
    browser,
    true,
  )
  const recipes = [
    'Caesar salad',
    'Pesto pasta',
    'Vegetable curry',
    'Pumpkin soup',
    'Mushroom risotto',
    'Apple tart',
    'Pancakes',
    'Ratatouille',
    'Chicken tagine',
    'Quinoa bowl',
    'Leek quiche',
    'Chocolate chip cookies',
    'Oatmeal',
    'Bean tacos',
    'Potato gratin',
    'Miso soup',
    'Chicken yassa',
    'Shakshuka',
    'Waffles',
    'Fried rice',
    'Hummus',
    'Margherita pizza',
    'Lentil dal',
    'Greek salad',
  ]
  const ingredients = [
    'Rice',
    'Tomatoes',
    'Carrots',
    'Zucchini',
    'Milk',
    'Eggs',
    'Yogurt',
    'Feta',
    'Quinoa',
    'Bread',
    'Pasta',
    'Chickpeas',
    'Pesto',
    'Spinach',
    'Corn',
    'Garlic',
    'Cucumber',
    'Pears',
    'Bananas',
    'Basil',
    'Chocolate',
    'Butter',
    'Apples',
    'Oats',
    'Olives',
    'Salt',
    'Flour',
    'Oil',
    'Beans',
    'Onions',
    'Lemon',
    'Lentils',
  ]
  const rows: Record<string, object[]> = {
    recipes: recipes.map((name, i) => ({
      name,
      portions: [4, 2, 6][i % 3],
      minutes: 10 + (i % 6) * 5,
      category: [0, 23].includes(i) ? 'salad' : [5, 6, 11, 18].includes(i) ? 'sweet' : 'main',
    })),
    meal_plans: Array.from({ length: 14 }, (_, i) => ({
      day: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][i >> 1],
      meal: i % 2 ? 'Dinner' : 'Lunch',
      recipe: recipes[i],
    })),
    inventory: ingredients.map((item, i) => ({
      item,
      quantity: 1 + (i % 4),
      location: [4, 5, 6, 7, 13, 21].includes(i) ? 'Refrigerator' : 'Kitchen',
    })),
    shopping_list: ingredients.slice(0, 9).map((item, i) => ({ item, done: i < 3, quantity: (i % 3) + 1 })),
    preferences: ['Vegetarian', 'Lactose-free', 'Mediterranean', 'Seasonal', 'Quick meals'].map(
      (name, i) => ({ name, enabled: i > 1 }),
    ),
  }
  const now = Date.now()
  const latest = [2, 14, 38, 120, 240]
  for (const [index, [collection, items]] of Object.entries(rows).entries()) {
    for (const [i, data] of items.entries()) {
      const minutes = i === 0 ? latest[index] : 250 + ((i * 117 + index * 241) % 1190)
      const actor = ['Kitchen agent', 'Console', 'AI assistant'][index % 3]
      const editor = { ...owner(id), actor }
      const edited = i === 0 && (index === 1 || index === 3)
      const doc = await insert(
        tx,
        editor,
        collection,
        data,
        new Date(now - (edited ? 1320 : minutes) * 60000),
      )
      if (edited) {
        const patch = index === 1 ? { recipe: recipes[18] } : { quantity: 2 }
        await mutate(
          tx,
          editor,
          collection,
          doc.id,
          'update',
          patch,
          undefined,
          new Date(now - minutes * 60000),
        )
      }
    }
  }
}
