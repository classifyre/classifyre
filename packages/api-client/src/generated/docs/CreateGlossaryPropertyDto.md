
# CreateGlossaryPropertyDto


## Properties

Name | Type
------------ | -------------
`name` | string
`label` | string
`description` | string
`valueTerm` | string
`baseType` | [GlossaryBaseType](GlossaryBaseType.md)
`reading` | string
`multiplicity` | [GlossaryMultiplicity](GlossaryMultiplicity.md)
`identifies` | boolean
`required` | boolean
`status` | string
`relationId` | string

## Example

```typescript
import type { CreateGlossaryPropertyDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "name": null,
  "label": null,
  "description": null,
  "valueTerm": null,
  "baseType": null,
  "reading": {object} belongs to {value},
  "multiplicity": null,
  "identifies": null,
  "required": null,
  "status": null,
  "relationId": null,
} satisfies CreateGlossaryPropertyDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as CreateGlossaryPropertyDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


