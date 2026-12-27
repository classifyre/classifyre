
# GlossaryPropertyDto


## Properties

Name | Type
------------ | -------------
`id` | string
`name` | string
`label` | string
`description` | string
`valueTerm` | [ModelTermRefDto](ModelTermRefDto.md)
`baseType` | [GlossaryBaseType](GlossaryBaseType.md)
`reading` | string
`readsAs` | string
`multiplicity` | [GlossaryMultiplicity](GlossaryMultiplicity.md)
`identifies` | boolean
`required` | boolean
`status` | string
`origin` | string
`createdBy` | string
`from` | [ModelTermRefDto](ModelTermRefDto.md)
`extras` | { [key: string]: any; }

## Example

```typescript
import type { GlossaryPropertyDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "name": null,
  "label": null,
  "description": null,
  "valueTerm": null,
  "baseType": null,
  "reading": null,
  "readsAs": Customer belongs to Region,
  "multiplicity": null,
  "identifies": null,
  "required": null,
  "status": null,
  "origin": null,
  "createdBy": null,
  "from": null,
  "extras": null,
} satisfies GlossaryPropertyDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as GlossaryPropertyDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


