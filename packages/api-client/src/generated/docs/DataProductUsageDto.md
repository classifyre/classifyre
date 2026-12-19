
# DataProductUsageDto


## Properties

Name | Type
------------ | -------------
`days` | number
`reads` | number
`readers` | number
`previous` | number
`perDay` | Array&lt;number&gt;

## Example

```typescript
import type { DataProductUsageDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "days": null,
  "reads": null,
  "readers": null,
  "previous": null,
  "perDay": null,
} satisfies DataProductUsageDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DataProductUsageDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


