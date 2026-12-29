
# CaseSignalDto


## Properties

Name | Type
------------ | -------------
`id` | string
`kind` | string
`severity` | string
`details` | { [key: string]: any; }
`path` | string
`occurrences` | number
`firstSeenAt` | Date
`lastSeenAt` | Date
`recoveredAt` | Date

## Example

```typescript
import type { CaseSignalDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "kind": null,
  "severity": null,
  "details": null,
  "path": null,
  "occurrences": null,
  "firstSeenAt": null,
  "lastSeenAt": null,
  "recoveredAt": null,
} satisfies CaseSignalDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as CaseSignalDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


