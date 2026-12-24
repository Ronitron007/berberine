import type { Library, LibraryDefinition, LibraryExtension } from '@openuidev/react-lang'

type Actions = NonNullable<LibraryDefinition['actions']>[number]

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
