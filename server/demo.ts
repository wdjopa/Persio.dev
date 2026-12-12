import { insert, mutate, owner, provision } from './model.ts'
import type { SQL } from './storage.ts'

// The demo is a separate, editable database. Import timestamps are relative to its creation.
export async function example(tx: SQL, browser: string) {
  const { id } = await provision(
    tx,
    { name: 'Meal Planner', description: 'Recettes, menus et courses de la semaine.' },
    browser,
    true,
  )
  const recipes = [
    'Salade César',
    'Pâtes au pesto',
    'Curry de légumes',
    'Soupe de potiron',
    'Risotto aux champignons',
    'Tarte aux pommes',
    'Pancakes',
    'Ratatouille',
    'Tajine de poulet',
    'Bowl de quinoa',
    'Quiche aux poireaux',
    'Cookies au chocolat',
    'Porridge',
    'Tacos de haricots',
    'Gratin dauphinois',
    'Soupe miso',
    'Poulet yassa',
    'Chakchouka',
    'Gaufres',
    'Riz sauté',
    'Houmous',
    'Pizza margherita',
    'Dahl de lentilles',
    'Salade grecque',
  ]
  const ingredients = [
    'Riz',
    'Tomates',
    'Carottes',
    'Courgettes',
    'Lait',
    'Œufs',
    'Yaourt',
    'Feta',
    'Quinoa',
    'Pain',
    'Pâtes',
    'Pois chiches',
    'Pesto',
    'Épinards',
    'Maïs',
    'Ail',
    'Concombre',
    'Poires',
    'Bananes',
    'Basilic',
    'Chocolat',
    'Beurre',
    'Pommes',
    'Avoine',
    'Olives',
    'Sel',
    'Farine',
    'Huile',
    'Haricots',
    'Oignons',
    'Citron',
    'Lentilles',
  ]
  const rows: Record<string, object[]> = {
    recipes: recipes.map((name, i) => ({
      name,
      portions: [4, 2, 6][i % 3],
      minutes: 10 + (i % 6) * 5,
      category: [0, 23].includes(i) ? 'salad' : [5, 6, 11, 18].includes(i) ? 'sweet' : 'main',
    })),
    meal_plans: Array.from({ length: 14 }, (_, i) => ({
      day: ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'][i >> 1],
      meal: i % 2 ? 'Dîner' : 'Déjeuner',
      recipe: recipes[i],
    })),
    inventory: ingredients.map((item, i) => ({
      item,
      quantity: 1 + (i % 4),
      location: [4, 5, 6, 7, 13, 21].includes(i) ? 'Réfrigérateur' : 'Cuisine',
    })),
    shopping_list: ingredients.slice(0, 9).map((item, i) => ({ item, done: i < 3, quantity: (i % 3) + 1 })),
    preferences: ['Végétarien', 'Sans lactose', 'Méditerranéen', 'De saison', 'Repas rapides'].map(
      (name, i) => ({ name, enabled: i > 1 }),
    ),
  }
  const now = Date.now()
  const latest = [2, 14, 38, 120, 240]
  for (const [index, [collection, items]] of Object.entries(rows).entries()) {
    for (const [i, data] of items.entries()) {
      const minutes = i === 0 ? latest[index] : 250 + ((i * 117 + index * 241) % 1190)
      const actor = ['Agent cuisine', 'Console', 'Assistant IA'][index % 3]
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
