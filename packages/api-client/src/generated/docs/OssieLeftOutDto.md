
# OssieLeftOutDto


## Properties

Name | Type
------------ | -------------
`tables` | number
`columns` | number
`links` | number
`metrics` | number
`objects` | number
`properties` | number
`dialects` | number

## Example

```typescript
import type { OssieLeftOutDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "tables": null,
  "columns": null,
  "links": null,
  "metrics": null,
  "objects": null,
  "properties": null,
  "dialects": null,
} satisfies OssieLeftOutDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as OssieLeftOutDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


