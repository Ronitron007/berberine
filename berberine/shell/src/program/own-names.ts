/**
 * The own component of a page wins (`kit_in_programs.own`).
 * @module @berberine/shell/program/own-names
 */
import type { Library, LibraryDefinition, LibraryExtension } from '@openuidev/react-lang'

type Actions = NonNullable<LibraryDefinition['actions']>[number]

/**
 * `extend` of OpenUI refuses a new component with the name of an entry. Then each new entry breaks the next install of a
 * page that has a component of that name. This `extend` gives such a component to `override` in place of `add`, so it stands
 * in each parent of the entry, and its `slots` are not read. The result has the same `extend`.
 */
export function ownNamesWin<A extends Actions>(library: Required<Library<A>>): Required<Library<A>> {
  const extend = library.extend.bind(library)
  return Object.assign(library, {
    extend: <B extends Actions = never>(extension: LibraryExtension<B>) => ownNamesWin(extend<B>(ownAsOverride(library, extension))),
  })
}

function ownAsOverride<A extends Actions>({ components }: Library, extension: LibraryExtension<A>): LibraryExtension<A> {
  const { add = [], override = [] } = extension.components ?? {}
  const component = (added: (typeof add)[number]) => ('slots' in added ? added.component : added)
  const own = add.map(component).filter(({ name }) => Object.hasOwn(components, name))
  if (own.length === 0) return extension
  return { ...extension, components: { ...extension.components, add: add.filter((added) => !own.includes(component(added))), override: [...override, ...own] } }
}
