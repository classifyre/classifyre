
# HeldObjectDto


## Properties

Name | Type
------------ | -------------
`termKey` | string
`term` | string
`properties` | [Array&lt;HeldPropertyDto&gt;](HeldPropertyDto.md)
`product` | [HeldInProductDto](HeldInProductDto.md)
`table` | [HeldInTableDto](HeldInTableDto.md)

## Example

```typescript
import type { HeldObjectDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "termKey": null,
  "term": Customer,
  "properties": null,
  "product": null,
  "table": null,
} satisfies HeldObjectDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as HeldObjectDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


