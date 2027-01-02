
# TagSummaryDto


## Properties

Name | Type
------------ | -------------
`id` | string
`key` | string
`name` | string
`description` | string
`isActive` | boolean
`value` | { [key: string]: any; }
`appliesTo` | [Array&lt;TagPlace&gt;](TagPlace.md)
`assignableBy` | string
`reportsFinding` | boolean
`level` | string

## Example

```typescript
import type { TagSummaryDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "key": null,
  "name": null,
  "description": null,
  "isActive": null,
  "value": null,
  "appliesTo": null,
  "assignableBy": null,
  "reportsFinding": null,
  "level": null,
} satisfies TagSummaryDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as TagSummaryDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


