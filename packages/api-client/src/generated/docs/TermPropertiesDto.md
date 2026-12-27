
# TermPropertiesDto


## Properties

Name | Type
------------ | -------------
`term` | [ModelTermRefDto](ModelTermRefDto.md)
`identified` | boolean
`baseType` | [GlossaryBaseType](GlossaryBaseType.md)
`rules` | Array&lt;string&gt;
`properties` | [Array&lt;GlossaryPropertyDto&gt;](GlossaryPropertyDto.md)
`usedBy` | [Array&lt;GlossaryPropertyDto&gt;](GlossaryPropertyDto.md)

## Example

```typescript
import type { TermPropertiesDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "term": null,
  "identified": null,
  "baseType": null,
  "rules": null,
  "properties": null,
  "usedBy": null,
} satisfies TermPropertiesDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as TermPropertiesDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


