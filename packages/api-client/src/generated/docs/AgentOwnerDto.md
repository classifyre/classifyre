
# AgentOwnerDto


## Properties

Name | Type
------------ | -------------
`sub` | string
`ref` | string
`displayName` | string
`active` | boolean
`inactiveReason` | string

## Example

```typescript
import type { AgentOwnerDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "sub": null,
  "ref": null,
  "displayName": null,
  "active": null,
  "inactiveReason": null,
} satisfies AgentOwnerDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as AgentOwnerDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


